<?php

namespace App\Http\Controllers\Api\Staff;

use App\Http\Controllers\Controller;
use App\Models\ServiceFee;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use OpenApi\Attributes as OA;

/**
 * The parish fee (arancel) for each appointment type and the certificate fee
 * for each record type, kept by the office on the Settings page. Bookings copy
 * the fee when they are made, and record requests when the office sets their
 * payment appointment, so a change here never changes earlier ones.
 */
class FeeController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    #[OA\Get(path: '/api/secretary/fees', summary: 'The fee for each appointment type and certificate', tags: ['Staff'], responses: [new OA\Response(response: 200, description: 'event_type, amount, and group (appointment or certificate) for each')])]
    public function index(): JsonResponse
    {
        return response()->json(['data' => self::all()]);
    }

    #[OA\Put(
        path: '/api/secretary/fees',
        summary: 'Set the fees; new bookings use them',
        description: 'fees: a list of {event_type, amount}, amounts in pesos.',
        tags: ['Staff'],
        responses: [new OA\Response(response: 200, description: 'Saved'), new OA\Response(response: 422, description: 'Invalid')],
    )]
    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'fees' => ['required', 'array'],
            'fees.*.event_type' => ['required', 'distinct', Rule::in(array_column(self::all(), 'event_type'))],
            'fees.*.amount' => ['required', 'numeric', 'min:0', 'max:99999999.99', 'decimal:0,2'],
        ], [
            'fees.*.amount.required' => 'Enter the fee in pesos, or 0 for none.',
            'fees.*.amount.min' => 'A fee can’t be below zero.',
            'fees.*.amount.decimal' => 'Use at most two decimal places.',
        ]);
        /** @var User $me */
        $me = $request->user();

        $changes = DB::transaction(function () use ($data, $me) {
            $changes = [];
            foreach ($data['fees'] as $row) {
                $fee = ServiceFee::query()->lockForUpdate()->firstOrNew(['event_type' => $row['event_type']]);
                $before = $fee->exists ? (float) $fee->amount : 0.0;
                $after = round((float) $row['amount'], 2);
                if (! $fee->exists || $before !== $after) {
                    $fee->fill(['amount' => $after, 'updated_by_user_id' => $me->user_id])->save();
                    $changes[$row['event_type']] = ['from' => $before, 'to' => $after];
                }
            }

            return $changes;
        });

        if ($changes) {
            $this->audit->log('FEES_UPDATED', 'service_fees', 'all', $me, ['changes' => $changes]);
        }

        return response()->json(['data' => self::all()]);
    }

    /**
     * Appointment fees, then certificate fees, each marked with its group.
     *
     * @return list<array{event_type: string, amount: float, group: string}>
     */
    private static function all(): array
    {
        return [
            ...array_map(fn (array $f) => [...$f, 'group' => 'appointment'], ServiceFee::schedule()),
            ...array_map(fn (array $f) => [...$f, 'group' => 'certificate'], ServiceFee::certificateSchedule()),
        ];
    }
}
