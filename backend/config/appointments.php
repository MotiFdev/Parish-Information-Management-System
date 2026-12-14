<?php

/*
| Booking rules for the parishioner Book Appointment page. Times are in the
| parish's local time (app.parish_timezone). A slot is taken when a Pending or
| Approved appointment overlaps it at the same venue type; for a Chapel venue
| only appointments at the same chapel count.
*/

return [
    // Extendable: add a type here and to the frontend's list.
    'event_types' => ['Mass Intention', 'House Blessing', 'Wedding Pre-interview', 'General Counseling'],

    // Start times offered per venue type (24-hour "HH:MM").
    'slots' => [
        'Parish Church' => ['08:00', '09:30', '11:00', '14:00', '15:30'],
        'Chapel' => ['09:00', '13:00', '15:00', '17:00'],
        'Home' => ['09:00', '10:30', '13:00', '15:00', '16:30'],
    ],

    /*
    | What the office needs before an appointment, by event type: key => what
    | the requester brings. Staff tick each one off as it arrives, and the
    | requester sees what is still missing. Confirm these with the parish
    | office; a type with no list needs nothing in advance.
    */
    'requirements' => [
        'Wedding Pre-interview' => [
            'baptismal_certificate' => 'Baptismal certificate of each partner, marked “For Marriage Purposes”',
            'confirmation_certificate' => 'Confirmation certificate of each partner',
            'psa_birth_certificate' => 'PSA birth certificate of each partner',
            'barangay_clearance' => 'Barangay clearance of each partner',
        ],
    ],

    /*
    | Reminders the requester sees once the appointment is approved, by event
    | type. Confirm these with the parish office.
    */
    'preparation' => [
        'Mass Intention' => [
            'Arrive at least 15 minutes before Mass.',
            'The intention is read during the Mass; tell an usher if a name was left out.',
        ],
        'House Blessing' => [
            'Someone from the household should be home to welcome the priest.',
            'Prepare a small table with a crucifix, a candle, and a bowl of water.',
        ],
        'Wedding Pre-interview' => [
            'Both partners come together.',
            'Bring the original documents listed under Requirements.',
            'The parish office will set the Pre-Cana seminar date after the interview.',
        ],
        'General Counseling' => [
            'Arrive 10 minutes early and check in at the parish office.',
        ],
    ],

    // Shown to the requester while a request waits for review.
    'review_notice' => env('APPOINTMENT_REVIEW_NOTICE', 'The parish office reviews requests in 2 to 3 business days.'),

    'duration_minutes' => (int) env('APPOINTMENT_DURATION_MINUTES', 60),

    // Bookable from this many days after today through booking_window_days after today.
    'min_notice_days' => (int) env('APPOINTMENT_MIN_NOTICE_DAYS', 1),
    'booking_window_days' => (int) env('APPOINTMENT_BOOKING_WINDOW_DAYS', 60),
];
