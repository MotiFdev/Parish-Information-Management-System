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
}
