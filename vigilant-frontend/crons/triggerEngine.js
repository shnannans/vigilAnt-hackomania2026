import axios from 'axios'
import { supabase } from '../server.js'

const COUNTRY_MAP = {
  'Japan': 'JP', 'Thailand': 'TH', 'Philippines': 'PH',
  'Indonesia': 'ID', 'Malaysia': 'MY'
}

const EVENT_TYPE_MAP = {
  'FL': 'FLOOD', 'EQ': 'EARTHQUAKE', 'TC': 'TYPHOON',
  'WF': 'WILDFIRE', 'VO': 'VOLCANO'
}

function mapEventType(code) {
  return EVENT_TYPE_MAP[code] || 'FLOOD'
}

function generateName(props) {
  const type = mapEventType(props.eventtype)
  const place = props.country || props.tostring || 'Unknown'
  const label = type.charAt(0) + type.slice(1).toLowerCase()
  return `${label} in ${place}`
}

export async function runTriggerEngine() {
  try {
    // GDACS API — alertlevel must be lowercase for their API
    const res = await axios.get(
      process.env.GDACS_API_URL || 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH',
      {
        params: {
          eventlist: 'FL,TC,EQ',
          alertlevel: 'orange,red',  // FIX: lowercase required by GDACS
          limit: 50,
        },
        timeout: 10000,
      }
    )

    const events = res.data?.features || []
    console.log(`[GDACS] Fetched ${events.length} relevant events`)

    for (const feature of events) {
      const props = feature.properties
      const countryCode = COUNTRY_MAP[props.country]
      if (!countryCode) continue

      const { data: pool } = await supabase
        .from('country_pools').select('id').eq('country', countryCode).single()
      if (!pool) continue

      // Dedup by GDACS event ID
      const sourceId = String(props.eventid)
      const { data: existing } = await supabase
        .from('disaster_events').select('id').eq('source_event_id', sourceId).maybeSingle()
      if (existing) continue

      const { error } = await supabase.from('disaster_events').insert({
        pool_id: pool.id,
        event_type: mapEventType(props.eventtype),
        name: generateName(props),
        severity: props.alertlevel?.toUpperCase() || 'ORANGE',
        location: props.tostring || props.country,
        country: countryCode,
        source_api: 'GDACS',
        source_event_id: sourceId,
        status: 'PENDING_CONFIRMATION',
        admin_confirmed: false,
      })

      if (error) {
        console.error('[GDACS] Insert error:', error.message)
        continue
      }

      await supabase.from('audit_log').insert({
        event_type: 'TRIGGER_DETECTED',
        pool_id: pool.id,
        description: `GDACS detected: ${generateName(props)} (${props.alertlevel})`,
        metadata: { source: 'GDACS', eventId: sourceId, alertLevel: props.alertlevel },
      })

      console.log(`[GDACS] ✅ New event: ${generateName(props)} → ${countryCode}`)
    }
  } catch (err) {
    console.error('[GDACS] Engine error:', err.message)
  }
}
