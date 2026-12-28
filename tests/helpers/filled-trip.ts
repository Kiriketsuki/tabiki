import { expect, type Page } from '@playwright/test'
import { sampleDevice } from './backup-device'
import { stubNetwork } from './real-database'

export const trip = '/trips/portugal-sample'
export const flight = 'sample-flight-out'
export const booking = (id: string) => trip + '/bookings/' + id

export async function filledBackup({ missingTime = false } = {}) {
  const { sql, backup } = await sampleDevice()
  try {
    sql.exec(`
      UPDATE trips SET name='Other trip',start_date='2028-05-10',end_date='2028-05-10' WHERE id='second';
      UPDATE trips SET body='Trip notes',extra_fields='{"future":{"value":"keep"},"time_zone":"Europe/Lisbon"}';
      UPDATE destinations SET extra_fields='{"future":123,"time_zone":"Europe/Lisbon"}';
      INSERT INTO days SELECT 'second-day','second',format_version,'2028-05-10',1,'Other day',cities,'Other notes',NULL FROM days WHERE day_number=1;
      UPDATE days SET extra_fields='{"time_zone":"Europe/Lisbon","future":[1,2]}';
      UPDATE items SET location_address='Sample address',location_place_id=id||'-place',booked=COALESCE(booked,0),
        extra_fields='{"future":{"value":"keep"},"notes":"Stop notes","time_zone":"Europe/Lisbon"}';
      UPDATE items SET extra_fields=json_set(extra_fields,'$.fixed',json('true'),'$.skipped',json('true')) WHERE id='arrive-lisbon';
      UPDATE items SET extra_fields=json_set(extra_fields,'$.fixed',json('true')) WHERE id='sunset-view';
      UPDATE budget_categories SET id='plan-hotels',currency='SGD';
      INSERT INTO budget_categories VALUES ('plan-food','plan','food',180,'SGD');
      INSERT INTO pins SELECT 'loose',trip_id,'user',NULL,NULL,lat,lng,'Extra place','Other address','other-id',NULL,created_at,updated_at FROM pins WHERE id='pin';
      DELETE FROM routes;
      WITH legs AS (
        SELECT items.id AS a,lead(items.id) OVER plan AS b, day_id AS d1, lead(day_id) OVER plan AS d2,trip_id AS trip,
          json_array(location_lng,location_lat) AS start,lead(json_array(location_lng,location_lat)) OVER plan AS end
        FROM items JOIN days ON days.id=items.day_id WHERE items.type!='transport'
        WINDOW plan AS (ORDER BY day_number,sort_order)
      )
      INSERT INTO routes SELECT trip||':'||a||':'||b,trip,a,b,d1,d2,'walk',1,125,90,
        json_object('type','LineString','coordinates',json_array(json(start),json(end))),'ors',d1!=d2,0,'2027-01-01','2027-01-02' FROM legs WHERE b IS NOT NULL;
    `)
    for (const [type, details] of Object.entries({
      activity: {
        venue: 'Gallery',
        ticket_count: 2,
        special_instructions: 'Side gate',
        time_slot: '13:00',
      },
      restaurant: {
        restaurant_name: 'Table',
        reservation_time: '19:00',
        party_size: 2,
        dietary_notes: 'No nuts',
      },
      generic: { custom_fields: { gate: 'West' } },
    })) {
      sql
        .prepare(
          `INSERT INTO bookings SELECT ?,trip_id,?,status,?,confirmation_code,provider,date_start,date_end,cost_amount,cost_currency,notes,?,created_at,updated_at FROM bookings WHERE id=?`,
        )
        .run(type, type, 'Sample ' + type, JSON.stringify({ details }), flight)
    }
    sql.exec(`
      UPDATE bookings SET provider='Sample provider',extra_fields=json_set(extra_fields,'$.future',42,'$.details.future','keep');
      INSERT INTO booking_item_links VALUES ('restaurant','lunch-market');
    `)
    if (missingTime)
      sql.exec(
        "UPDATE items SET time_start=NULL,time_end=NULL WHERE id='metro-to-hotel'",
      )
    return Buffer.from(await backup.create())
  } finally {
    sql.close()
  }
}

export async function restore(page: Page, buffer: Buffer) {
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Restore' })).toBeEnabled({
    timeout: 20_000,
  })
  await page
    .getByLabel('Choose a backup')
    .setInputFiles({ name: 'sample.zip', mimeType: 'application/zip', buffer })
}

export async function fillPhone(
  page: Page,
  options?: { missingTime: boolean },
) {
  await stubNetwork(page)
  await page.clock.setFixedTime(new Date('2027-05-10T11:40:00Z'))
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'canShare', { value: () => false }),
  )
  await restore(page, await filledBackup(options))
  await expect(page.getByRole('status')).toContainText('restored 2 trips')
}

export const phone = {
  viewport: { width: 390, height: 664 },
  hasTouch: true,
  serviceWorkers: 'block' as const,
  timezoneId: 'Europe/Lisbon',
}
export const tap = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' }).tap()
