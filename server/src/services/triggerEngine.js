import axios from 'axios'
import { supabase } from '../supabase.js'

// Countries vigilAnt covers + their GDACS country codes
const COVERED_COUNTRIES = {
  Japan: 'JP',
  Thailand: 'TH',
  Philippines: 'PH',
  Indonesia: 'ID',
  Malaysia: 'MY',
  // GDACS uses full names — add variants
  'Viet Nam': null, // not in scope
  Myanmar: null,
}

// Map GDACS event type codes to our enum
const EVENT_TYPE_MAP = {
  FL: 'FLOOD',
  EQ: 'EARTHQUAKE',
  TC: 'TYPHOON',
  VO: 'WILDFIRE', // Volcano — mapped to wildfire for simplicity
  WF: 'WILDFIRE',
}

/**
 * CRON: Polls GDACS API every 15 minutes.
 * Creates disaster_event rows for new orange/red alerts in covered countries.
 * Admin must then confirm to trigger payout.
 */
export async function runTriggerEngine() {
  console.log('[TRIGGER] Polling GDACS...')

  try {
    const response = await axios.get(process.env.GDACS_API_URL, {
      params: {
        eventlist: 'FL,TC,EQ,WF',
        alertlevel: 'Orange,Red',
        fromdate: getFromDate(),
        todate: new Date().toISOString().split('T')[0],
      },
      timeout: 10000,
    })

    const events = response.data?.features || []
    console.log(`[TRIGGER] GDACS returned ${events.length} events`)

    for (const feature of events) {
      await processGDACSEvent(feature)
    }
  } catch (err) {
    console.error('[TRIGGER] GDACS poll failed:', err.message)
    // Don't throw — cron should keep running
  }
}

async function processGDACSEvent(feature) {
  const props = feature.properties

  // Extract country
  const country = resolveCountry(props.country || props.countryname || '')
  if (!country) return // Not a covered country

  // Extract event type
  const eventType = EVENT_TYPE_MAP[props.eventtype]
  if (!eventType) return // Not a covered event type

  const sourceEventId = String(props.eventid || props.id)

  // Dedup check — don't create the same event twice
  const { data: existing } = await supabase
    .from('disaster_events')
    .select('id')
    .eq('source_event_id', sourceEventId)
    .eq('source_api', 'GDACS')
    .single()

  if (existing) return // Already processed

  // Find the pool for this country
  const { data: pool } = await supabase
    .from('country_pools')
    .select('id, country_name')
    .eq('country', country)
    .single()

  if (!pool) {
    console.log(`[TRIGGER] No pool found for country: ${country}`)
    return
  }

  const name = generateEventName(eventType, props)
  const severity = props.alertlevel?.toUpperCase() || 'ORANGE'

  const { data: event, error } = await supabase
    .from('disaster_events')
    .insert({
      pool_id: pool.id,
      event_type: eventType,
      name,
      severity,
      location: props.name || props.location || '',
      country,
      source_api: 'GDACS',
      source_event_id: sourceEventId,
      status: 'PENDING_CONFIRMATION',
      admin_confirmed: false,
    })
    .select()
    .single()

  if (error) {
    console.error('[TRIGGER] Failed to insert event:', error.message)
    return
  }

  await supabase.from('audit_log').insert({
    event_type: 'TRIGGER_DETECTED',
    pool_id: pool.id,
    disaster_event_id: event.id,
    description: `GDACS detected: ${name} (${severity}) in ${pool.country_name}. Awaiting admin confirmation.`,
    metadata: { gdacs_event_id: sourceEventId, alert_level: severity },
  })

  console.log(`[TRIGGER] New event created: ${name} in ${country} (${severity})`)
}

/**
 * Map GDACS country string to our 2-letter code
 */
function resolveCountry(gdacsCountry) {
  const normalized = gdacsCountry?.trim()
  if (!normalized) return null

  const directMap = {
    Japan: 'JP',
    Thailand: 'TH',
    Philippines: 'PH',
    Indonesia: 'ID',
    Malaysia: 'MY',
  }

  for (const [name, code] of Object.entries(directMap)) {
    if (normalized.toLowerCase().includes(name.toLowerCase())) {
      return code
    }
  }
  return null
}

/**
 * Generate a human-readable event name
 */
function generateEventName(eventType, props) {
  const location = props.name || props.location || props.country || 'Unknown location'
  const typeLabel = {
    FLOOD: 'Flood',
    EARTHQUAKE: 'Earthquake',
    TYPHOON: 'Typhoon',
    WILDFIRE: 'Wildfire',
  }[eventType] || eventType

  return `${typeLabel} in ${location}`
}

/**
 * Return ISO date string for 30 days ago (poll window)
 */
function getFromDate() {
  const d = new Date()
  d.setDate(d.getDate() - 30)
  return d.toISOString().split('T')[0]
}

/**
 * MANUAL TRIGGER — for demo/testing
 * Creates a fake disaster event directly without GDACS.
 * Call this from admin panel during hackathon demo.
 */
export async function createManualTrigger({ country, eventType, name, severity = 'ORANGE' }) {
  const { data: pool } = await supabase
    .from('country_pools')
    .select('id')
    .eq('country', country.toUpperCase())
    .single()

  if (!pool) throw new Error(`No pool for country: ${country}`)

  const { data: event } = await supabase
    .from('disaster_events')
    .insert({
      pool_id: pool.id,
      event_type: eventType,
      name: name || `${eventType} in ${country}`,
      severity,
      country: country.toUpperCase(),
      source_api: 'MANUAL',
      source_event_id: `MANUAL-${Date.now()}`,
      status: 'PENDING_CONFIRMATION',
    })
    .select()
    .single()

  await supabase.from('audit_log').insert({
    event_type: 'TRIGGER_DETECTED',
    pool_id: pool.id,
    disaster_event_id: event.id,
    description: `Manual trigger created: ${event.name}`,
  })

  return event
}