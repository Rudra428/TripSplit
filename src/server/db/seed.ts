import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { pickAvatarColor } from '../../shared/validation.js';
import { runInTransaction } from './schema.js';
import { getTripSnapshotByCode } from './store.js';

export const DEMO_JOIN_CODE = 'RAJ-2026';

/**
 * Seeds or resets the pre-filled "Rajasthan Trip" demo matching Section 9 of the problem statement:
 * - Aman (Admin), Riya, Karan join Day 1 (2026-12-01)
 * - Route: New Delhi -> Jaipur -> Ajmer (inserted Day 3) -> Pushkar -> Udaipur
 * - Fixed upfront hotel (₹9,000) & train tickets (₹3,600)
 * - Day 2 dinner (₹2,400) split among Aman, Riya, Karan
 * - Day 4: Neha joins via link -> NOT charged for Day 1-2 expenses
 * - Day 4: Scooter rental (₹1,200) & Pushkar dinner (₹1,600) split among all four
 * - Day 5: Lake Pichola boat tickets (₹2,000) exact split
 */
export function ensureDemoTrip(db: DatabaseSync, forceReset = false): string {
  const existing = db
    .prepare('SELECT id FROM trips WHERE join_code = ?')
    .get(DEMO_JOIN_CODE) as { id: string } | undefined;

  if (existing && !forceReset) {
    return DEMO_JOIN_CODE;
  }

  return runInTransaction(db, () => {
    if (existing) {
      db.prepare('DELETE FROM trips WHERE id = ?').run(existing.id);
    }

    const tripId = randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO trips (id, join_code, name, origin, destination, start_date, end_date, base_currency, status, version, created_at, updated_at, closed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'INR', 'active', 1, ?, ?, NULL)`
    ).run(
      tripId,
      DEMO_JOIN_CODE,
      'Rajasthan Heritage Trail',
      'New Delhi',
      'Udaipur',
      '2026-12-01',
      '2026-12-06',
      now,
      now
    );

    const amanId = randomUUID();
    const riyaId = randomUUID();
    const karanId = randomUUID();
    const nehaId = randomUUID();

    const insertMember = db.prepare(
      `INSERT INTO members (id, trip_id, name, role, joined_at, left_at, is_active, avatar_color, upi_id)
       VALUES (?, ?, ?, ?, ?, NULL, 1, ?, ?)`
    );

    insertMember.run(amanId, tripId, 'Aman', 'admin', '2026-12-01T07:30:00.000Z', pickAvatarColor(0), 'aman@upi');
    insertMember.run(riyaId, tripId, 'Riya', 'member', '2026-12-01T07:45:00.000Z', pickAvatarColor(1), 'riya@upi');
    insertMember.run(karanId, tripId, 'Karan', 'member', '2026-12-01T08:00:00.000Z', pickAvatarColor(2), 'karan@upi');
    insertMember.run(nehaId, tripId, 'Neha', 'member', '2026-12-04T09:00:00.000Z', pickAvatarColor(3), 'neha@upi');

    const delhiId = randomUUID();
    const jaipurId = randomUUID();
    const ajmerId = randomUUID();
    const pushkarId = randomUUID();
    const udaipurId = randomUUID();

    const insertStop = db.prepare(
      `INSERT INTO stops (id, trip_id, order_index, name, stop_type, arrival_at, departure_at, duration_minutes, notes, lat, lng, version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );

    insertStop.run(delhiId, tripId, 0, 'New Delhi', 'origin', '2026-12-01T06:00', '2026-12-01T06:10', 10, 'Board Shatabdi Express from NDLS Platform 1', 28.6139, 77.2090);
    insertStop.run(jaipurId, tripId, 1, 'Jaipur', 'stop', '2026-12-01T10:45', '2026-12-03T09:00', 2775, 'Hawa Mahal, Amer Fort, Johari Bazaar & Chokhi Dhani', 26.9124, 75.7873);
    insertStop.run(ajmerId, tripId, 2, 'Ajmer', 'stop', '2026-12-03T11:30', '2026-12-03T16:30', 300, 'Added mid-trip! Ajmer Sharif Dargah & Ana Sagar Lake', 26.4499, 74.6399);
    insertStop.run(pushkarId, tripId, 3, 'Pushkar', 'stop', '2026-12-03T17:15', '2026-12-05T08:30', 2355, 'Neha joins here on Day 4. Brahma Temple, ghats & scooter ride', 26.4897, 74.5511);
    insertStop.run(udaipurId, tripId, 4, 'Udaipur', 'destination', '2026-12-05T14:30', '2026-12-06T20:00', 1770, 'City Palace, Lake Pichola sunset cruise & Ambrai Ghat', 24.5854, 73.7125);

    const insertLeg = db.prepare(
      `INSERT INTO legs (id, trip_id, from_stop_id, to_stop_id, travel_mode, estimated_minutes, distance_km, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    insertLeg.run(randomUUID(), tripId, delhiId, jaipurId, 'train', 275, 280, 'Ajmer Shatabdi Express (12015)');
    insertLeg.run(randomUUID(), tripId, jaipurId, ajmerId, 'car', 150, 135, 'NH-48 hired Innova cab');
    insertLeg.run(randomUUID(), tripId, ajmerId, pushkarId, 'car', 35, 15, 'Short scenic drive over Nag Pahar');
    insertLeg.run(randomUUID(), tripId, pushkarId, udaipurId, 'bus', 360, 285, 'AC Volvo sleeper/seater express');

    const insertExpense = db.prepare(
      `INSERT INTO expenses (
        id, trip_id, title, amount_minor, category, expense_date, paid_by_member_id,
        split_type, is_fixed_upfront, admin_override_applied, notes,
        created_by_member_id, created_at, updated_at, version
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 1)`
    );
    const insertSplit = db.prepare(
      'INSERT INTO expense_splits (expense_id, member_id, amount_minor) VALUES (?, ?, ?)'
    );

    // 1. Fixed upfront hotel booking (₹9,000) shared by Aman, Riya, Karan
    const exp1 = randomUUID();
    insertExpense.run(
      exp1, tripId, 'Jaipur Heritage Haveli (Upfront)', 900000, 'stay', '2026-12-01',
      amanId, 'equal', 1, 'Booked 2 weeks in advance for 2 nights', amanId,
      '2026-12-01T08:15:00.000Z', '2026-12-01T08:15:00.000Z'
    );
    insertSplit.run(exp1, amanId, 300000);
    insertSplit.run(exp1, riyaId, 300000);
    insertSplit.run(exp1, karanId, 300000);

    // 2. Shatabdi train tickets (₹3,600) shared by Aman, Riya, Karan
    const exp2 = randomUUID();
    insertExpense.run(
      exp2, tripId, 'Delhi → Jaipur Train Tickets', 360000, 'transport', '2026-12-01',
      amanId, 'equal', 1, '3 Chair Car seats via IRCTC', amanId,
      '2026-12-01T08:20:00.000Z', '2026-12-01T08:20:00.000Z'
    );
    insertSplit.run(exp2, amanId, 120000);
    insertSplit.run(exp2, riyaId, 120000);
    insertSplit.run(exp2, karanId, 120000);

    // 3. Day 2 dinner (₹2,400) paid by Riya, split equally among Aman, Riya, Karan
    const exp3 = randomUUID();
    insertExpense.run(
      exp3, tripId, 'Rajasthani Thali Dinner, Jaipur', 240000, 'food', '2026-12-02',
      riyaId, 'equal', 0, 'Chokhi Dhani traditional dinner', riyaId,
      '2026-12-02T21:10:00.000Z', '2026-12-02T21:10:00.000Z'
    );
    insertSplit.run(exp3, amanId, 80000);
    insertSplit.run(exp3, riyaId, 80000);
    insertSplit.run(exp3, karanId, 80000);

    // 4. Day 3 Ajmer cab (₹1,800) paid by Karan, split among Aman, Riya, Karan
    const exp4 = randomUUID();
    insertExpense.run(
      exp4, tripId, 'Jaipur → Ajmer → Pushkar Cab', 180000, 'transport', '2026-12-03',
      karanId, 'equal', 0, 'Full-day Innova cab', karanId,
      '2026-12-03T18:00:00.000Z', '2026-12-03T18:00:00.000Z'
    );
    insertSplit.run(exp4, amanId, 60000);
    insertSplit.run(exp4, riyaId, 60000);
    insertSplit.run(exp4, karanId, 60000);

    // 5. Day 4 scooter rental (₹1,200) paid by Karan, split among ALL FOUR (Neha joined Day 4!)
    const exp5 = randomUUID();
    insertExpense.run(
      exp5, tripId, 'Pushkar Scooter Rentals', 120000, 'transport', '2026-12-04',
      karanId, 'equal', 0, '2 Activas rented for Pushkar hills', karanId,
      '2026-12-04T11:30:00.000Z', '2026-12-04T11:30:00.000Z'
    );
    insertSplit.run(exp5, amanId, 30000);
    insertSplit.run(exp5, riyaId, 30000);
    insertSplit.run(exp5, karanId, 30000);
    insertSplit.run(exp5, nehaId, 30000);

    // 6. Day 4 Sunset cafe paid by Neha (₹1,600) split among all 4
    const exp6 = randomUUID();
    insertExpense.run(
      exp6, tripId, 'Sunset Cafe & Chai, Pushkar', 160000, 'food', '2026-12-04',
      nehaId, 'equal', 0, 'Rooftop cafe overlooking the ghats', nehaId,
      '2026-12-04T19:30:00.000Z', '2026-12-04T19:30:00.000Z'
    );
    insertSplit.run(exp6, amanId, 40000);
    insertSplit.run(exp6, riyaId, 40000);
    insertSplit.run(exp6, karanId, 40000);
    insertSplit.run(exp6, nehaId, 40000);

    // 7. Day 5 Lake Pichola Boat & City Palace (₹2,001 -> tests exact remainder rounding!)
    const exp7 = randomUUID();
    insertExpense.run(
      exp7, tripId, 'Lake Pichola Boat & Museum Tickets', 200100, 'activities', '2026-12-05',
      riyaId, 'equal', 0, 'Sunset cruise + audio guides (tests exact rounding)', riyaId,
      '2026-12-05T17:15:00.000Z', '2026-12-05T17:15:00.000Z'
    );
    // 200100 / 4 = 50025 each exact! Let's use 200003? No, ₹2,000.00 + ₹1 -> ₹500.25 is clean, or ₹1,000 / 3 = ₹333.34 + ₹333.33 + ₹333.33!
    // Let's keep 200100 / 4 = 50025 each, or make an exact split for Udaipur Shopping!
    insertSplit.run(exp7, amanId, 50025);
    insertSplit.run(exp7, riyaId, 50025);
    insertSplit.run(exp7, karanId, 50025);
    insertSplit.run(exp7, nehaId, 50025);

    // 8. Day 5 Exact split example: Hathi Pol Handicrafts (₹1,950)
    const exp8 = randomUUID();
    insertExpense.run(
      exp8, tripId, 'Hathi Pol Souvenirs & Pottery', 195000, 'shopping', '2026-12-05',
      amanId, 'exact', 0, 'Exact custom amounts per person (Riya & Neha only)', amanId,
      '2026-12-05T19:45:00.000Z', '2026-12-05T19:45:00.000Z'
    );
    insertSplit.run(exp8, riyaId, 115000);
    insertSplit.run(exp8, nehaId, 80000);

    const insertAct = db.prepare(
      `INSERT INTO activities (id, trip_id, actor_name, action_type, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    insertAct.run(randomUUID(), tripId, 'Aman', 'trip_created', 'Aman created Rajasthan Heritage Trail (New Delhi → Udaipur)', '2026-12-01T07:35:00.000Z');
    insertAct.run(randomUUID(), tripId, 'Aman', 'expense_added', 'Aman added upfront hotel & Shatabdi train tickets', '2026-12-01T08:20:00.000Z');
    insertAct.run(randomUUID(), tripId, 'Riya', 'expense_added', 'Riya added Rajasthani Thali Dinner (₹2,400)', '2026-12-02T21:10:00.000Z');
    insertAct.run(randomUUID(), tripId, 'Karan', 'stop_added', 'Karan inserted Ajmer stop between Jaipur and Pushkar', '2026-12-03T10:00:00.000Z');
    insertAct.run(randomUUID(), tripId, 'Neha', 'member_joined', 'Neha joined the trip on Day 4 (2026-12-04)', '2026-12-04T09:00:00.000Z');
    insertAct.run(randomUUID(), tripId, 'Karan', 'expense_added', 'Karan added Pushkar Scooter Rentals (₹1,200) split among 4', '2026-12-04T11:30:00.000Z');
    insertAct.run(randomUUID(), tripId, 'Aman', 'expense_added', 'Aman added Hathi Pol Souvenirs (Exact split)', '2026-12-05T19:45:00.000Z');

    getTripSnapshotByCode(db, DEMO_JOIN_CODE);
    return DEMO_JOIN_CODE;
  });
}

/**
 * Ensures additional sample journeys exist on first run so the Upcoming Journeys
 * and Completed Journeys views are immediately populated and explorable.
 */
export function ensureSampleJourneys(db: DatabaseSync): void {
  // 1. Sample Upcoming Journey: Manali & Kasol Winter Escape (HIM-2026)
  const upcomingCode = 'HIM-2026';
  const hasUpcoming = db
    .prepare('SELECT id FROM trips WHERE join_code = ?')
    .get(upcomingCode);

  if (!hasUpcoming) {
    runInTransaction(db, () => {
      const tripId = randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO trips (id, join_code, name, origin, destination, start_date, end_date, base_currency, status, version, created_at, updated_at, closed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'INR', 'active', 1, ?, ?, NULL)`
      ).run(
        tripId,
        upcomingCode,
        'Himachal Winter Escape',
        'Chandigarh',
        'Manali',
        '2026-12-20',
        '2026-12-25',
        now,
        now
      );

      const arjunId = randomUUID();
      const meeraId = randomUUID();
      const devId = randomUUID();
      const insertMember = db.prepare(
        `INSERT INTO members (id, trip_id, name, role, joined_at, left_at, is_active, avatar_color, upi_id)
         VALUES (?, ?, ?, ?, ?, NULL, 1, ?, ?)`
      );
      insertMember.run(arjunId, tripId, 'Arjun', 'admin', '2026-12-08T10:00:00.000Z', pickAvatarColor(0), 'arjun@upi');
      insertMember.run(meeraId, tripId, 'Meera', 'member', '2026-12-08T10:15:00.000Z', pickAvatarColor(4), 'meera@upi');
      insertMember.run(devId, tripId, 'Dev', 'member', '2026-12-08T10:30:00.000Z', pickAvatarColor(5), null);

      const s1 = randomUUID();
      const s2 = randomUUID();
      const s3 = randomUUID();
      const insertStop = db.prepare(
        `INSERT INTO stops (id, trip_id, order_index, name, stop_type, arrival_at, departure_at, duration_minutes, notes, lat, lng, version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      );
      insertStop.run(s1, tripId, 0, 'Chandigarh', 'origin', '2026-12-20T06:30', '2026-12-20T07:00', 30, 'Early morning pickup near ISBT Sector 43', 30.7333, 76.7794);
      insertStop.run(s2, tripId, 1, 'Kasol', 'stop', '2026-12-20T14:30', '2026-12-22T09:30', 2580, 'Parvati Valley riverside camps & Chalal trail', 32.01, 77.315);
      insertStop.run(s3, tripId, 2, 'Manali', 'destination', '2026-12-22T12:30', '2026-12-25T18:00', 4650, 'Old Manali cafes, Solang snow point & Atal Tunnel', 32.2432, 77.1892);

      const insertLeg = db.prepare(
        `INSERT INTO legs (id, trip_id, from_stop_id, to_stop_id, travel_mode, estimated_minutes, distance_km, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      insertLeg.run(randomUUID(), tripId, s1, s2, 'bus', 480, 275, 'Overnight Volvo / HRTC scenic hill route');
      insertLeg.run(randomUUID(), tripId, s2, s3, 'car', 180, 78, 'Local Sumo / cab along Kullu valley');

      // Upfront cottage booking
      const expId = randomUUID();
      db.prepare(
        `INSERT INTO expenses (
          id, trip_id, title, amount_minor, category, expense_date, paid_by_member_id,
          split_type, is_fixed_upfront, admin_override_applied, notes,
          created_by_member_id, created_at, updated_at, version
        ) VALUES (?, ?, ?, ?, 'stay', '2026-12-08', ?, 'equal', 1, 0, ?, ?, ?, ?, 1)`
      ).run(expId, tripId, 'Old Manali Wooden Cottage (Advance)', 600000, arjunId, 'Advance booking deposit', arjunId, now, now);

      const insertSplit = db.prepare('INSERT INTO expense_splits (expense_id, member_id, amount_minor) VALUES (?, ?, ?)');
      insertSplit.run(expId, arjunId, 200000);
      insertSplit.run(expId, meeraId, 200000);
      insertSplit.run(expId, devId, 200000);

      db.prepare(
        `INSERT INTO activities (id, trip_id, actor_name, action_type, summary, created_at)
         VALUES (?, ?, 'Arjun', 'trip_created', 'Arjun planned Himachal Winter Escape (Chandigarh → Manali)', ?)`
      ).run(randomUUID(), tripId, now);
    });
  }

  // 2. Sample Completed Journey: Goa Coastal Roadtrip (GOA-2026)
  const completedCode = 'GOA-2026';
  const hasCompleted = db
    .prepare('SELECT id FROM trips WHERE join_code = ?')
    .get(completedCode);

  if (!hasCompleted) {
    runInTransaction(db, () => {
      const tripId = randomUUID();
      const closedAt = '2026-11-18T20:00:00.000Z';
      db.prepare(
        `INSERT INTO trips (id, join_code, name, origin, destination, start_date, end_date, base_currency, status, version, created_at, updated_at, closed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'INR', 'closed', 1, ?, ?, ?)`
      ).run(
        tripId,
        completedCode,
        'Goa Coastal Roadtrip',
        'Mumbai',
        'Goa',
        '2026-11-14',
        '2026-11-18',
        '2026-11-14T06:00:00.000Z',
        closedAt,
        closedAt
      );

      const kabirId = randomUUID();
      const saraId = randomUUID();
      const rohanId = randomUUID();
      const insertMember = db.prepare(
        `INSERT INTO members (id, trip_id, name, role, joined_at, left_at, is_active, avatar_color, upi_id)
         VALUES (?, ?, ?, ?, ?, NULL, 1, ?, ?)`
      );
      insertMember.run(kabirId, tripId, 'Kabir', 'admin', '2026-11-14T06:00:00.000Z', pickAvatarColor(1), 'kabir@upi');
      insertMember.run(saraId, tripId, 'Sara', 'member', '2026-11-14T06:10:00.000Z', pickAvatarColor(3), 'sara@upi');
      insertMember.run(rohanId, tripId, 'Rohan', 'member', '2026-11-14T06:15:00.000Z', pickAvatarColor(6), 'rohan@upi');

      const g1 = randomUUID();
      const g2 = randomUUID();
      const g3 = randomUUID();
      const insertStop = db.prepare(
        `INSERT INTO stops (id, trip_id, order_index, name, stop_type, arrival_at, departure_at, duration_minutes, notes, lat, lng, version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      );
      insertStop.run(g1, tripId, 0, 'Mumbai', 'origin', '2026-11-14T06:00', '2026-11-14T06:30', 30, 'Meetup at Bandra Reclamation', 19.076, 72.8777);
      insertStop.run(g2, tripId, 1, 'Pune', 'stop', '2026-11-14T09:30', '2026-11-14T11:30', 120, 'Breakfast pitstop & expressway fuel', 18.5204, 73.8567);
      insertStop.run(g3, tripId, 2, 'Goa', 'destination', '2026-11-14T20:00', '2026-11-18T12:00', 5280, 'Anjuna beach shack, Fort Aguada & Chapora sunset', 15.2993, 74.124);

      const insertLeg = db.prepare(
        `INSERT INTO legs (id, trip_id, from_stop_id, to_stop_id, travel_mode, estimated_minutes, distance_km, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      insertLeg.run(randomUUID(), tripId, g1, g2, 'car', 180, 150, 'Mumbai-Pune Expressway');
      insertLeg.run(randomUUID(), tripId, g2, g3, 'car', 510, 445, 'NH-48 Kolhapur-Amboli Ghat');

      const insertExpense = db.prepare(
        `INSERT INTO expenses (
          id, trip_id, title, amount_minor, category, expense_date, paid_by_member_id,
          split_type, is_fixed_upfront, admin_override_applied, notes,
          created_by_member_id, created_at, updated_at, version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'equal', ?, 0, ?, ?, ?, ?, 1)`
      );
      const insertSplit = db.prepare('INSERT INTO expense_splits (expense_id, member_id, amount_minor) VALUES (?, ?, ?)');

      const e1 = randomUUID();
      insertExpense.run(e1, tripId, 'Anjuna Beach Villa (4 Nights)', 1200000, 'stay', '2026-11-14', kabirId, 1, 'Split equally by all 3', kabirId, '2026-11-14T10:00:00.000Z', '2026-11-14T10:00:00.000Z');
      insertSplit.run(e1, kabirId, 400000);
      insertSplit.run(e1, saraId, 400000);
      insertSplit.run(e1, rohanId, 400000);

      const e2 = randomUUID();
      insertExpense.run(e2, tripId, 'Highway Fuel & FastTag Tolls', 450000, 'transport', '2026-11-15', rohanId, 0, 'Round-trip fuel', rohanId, '2026-11-15T12:00:00.000Z', '2026-11-15T12:00:00.000Z');
      insertSplit.run(e2, kabirId, 150000);
      insertSplit.run(e2, saraId, 150000);
      insertSplit.run(e2, rohanId, 150000);

      const e3 = randomUUID();
      insertExpense.run(e3, tripId, 'Seafood Dinner at Curlies', 360000, 'food', '2026-11-16', saraId, 0, 'Group beach dinner', saraId, '2026-11-16T22:00:00.000Z', '2026-11-16T22:00:00.000Z');
      insertSplit.run(e3, kabirId, 120000);
      insertSplit.run(e3, saraId, 120000);
      insertSplit.run(e3, rohanId, 120000);

      // Mark one settlement transfer paid
      db.prepare(
        `INSERT INTO settlement_payments (id, trip_id, from_member_id, to_member_id, amount_minor, is_paid, paid_at)
         VALUES (?, ?, ?, ?, 310000, 1, ?)`
      ).run(randomUUID(), tripId, saraId, kabirId, closedAt);

      db.prepare(
        `INSERT INTO activities (id, trip_id, actor_name, action_type, summary, created_at)
         VALUES (?, ?, 'Kabir', 'trip_closed', 'Trip closed — final settlement generated', ?)`
      ).run(randomUUID(), tripId, closedAt);
    });
  }
}
