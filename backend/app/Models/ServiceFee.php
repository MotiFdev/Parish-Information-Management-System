<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Model;

/**
 * The parish fee (arancel) for one appointment type. A booking copies the
 * amount when it is made, so changing a fee never changes earlier bookings.
 */
#[Table(key: 'service_fee_id')]
#[Fillable(['event_type', 'amount', 'updated_by_user_id'])]
class ServiceFee extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['amount' => 'decimal:2'];
    }

    /** The current fee for a type; zero when none is set. */
    public static function for(string $eventType): string
    {
        return (string) (static::query()->where('event_type', $eventType)->value('amount') ?? '0.00');
    }

    /**
     * Every bookable type with its fee, in the booking form's order.
     *
     * @return list<array{event_type: string, amount: float}>
     */
    public static function schedule(): array
    {
        $amounts = static::query()->pluck('amount', 'event_type');

        return array_map(
            fn (string $type) => ['event_type' => $type, 'amount' => (float) ($amounts[$type] ?? 0)],
            config('appointments.event_types'),
        );
    }

    /** The service_fees key for a record type's certificate, e.g. "Baptism certificate". */
    public static function certificateKey(string $recordType): string
    {
        return "{$recordType} certificate";
    }

    /** The current certificate fee for a record type; zero when none is set. */
    public static function forCertificate(string $recordType): string
    {
        return static::for(self::certificateKey($recordType));
    }

    /**
     * The certificate fee for each record type, keyed like the fee list.
     *
     * @return list<array{event_type: string, amount: float}>
     */
    public static function certificateSchedule(): array
    {
        $amounts = static::query()->pluck('amount', 'event_type');

        return array_map(function (string $recordType) use ($amounts) {
            $key = self::certificateKey($recordType);

            return ['event_type' => $key, 'amount' => (float) ($amounts[$key] ?? 0)];
        }, array_keys(config('record_requests.forms')));
    }
}
