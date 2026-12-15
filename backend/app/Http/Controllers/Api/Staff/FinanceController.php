<?php

namespace App\Http\Controllers\Api\Staff;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\Offering;
use App\Services\ParishFinance;
use App\Services\StaffReports;
use App\Support\DisplayName;
use App\Support\FundAllocation;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use OpenApi\Attributes as OA;

/**
 * Financial Management for the parish office: the dashboard and Fund
 * Allocation figures for one month, and the monthly, quarterly, and annual
 * financial reports. All amounts are in Philippine pesos.
 */
class FinanceController extends Controller
{
    public function __construct(private ParishFinance $finance) {}

    #[OA\Get(
        path: '/api/secretary/finance',
        summary: 'The financial summary and fund allocation for one month (month as YYYY-MM)',
        tags: ['Staff'],
        responses: [new OA\Response(response: 200, description: 'Totals, each fund, collections by type, collections waiting for verification, and the last six months')],
    )]
    public function show(Request $request): JsonResponse
    {
        $tz = StaffReports::timezone();
        $data = $request->validate(['month' => ['nullable', 'date_format:Y-m']]);
        $month = $data['month'] ?? CarbonImmutable::now($tz)->format('Y-m');
        $first = CarbonImmutable::createFromFormat('!Y-m', $month, $tz);
        [$start, $end] = [$first->toDateString(), $first->addMonth()->toDateString()];
        $totals = $this->finance->totals($start, $end);
        $waiting = Offering::query()->whereNull('verified_at')->selectRaw('count(*) as entries, coalesce(sum(amount), 0) as total')->toBase()->first();

        return response()->json([
            'month' => $month,
            'currency' => 'PHP',
            'opening_balance' => FundAllocation::openingBalance(),
            'fund_balance' => $this->finance->balanceBefore($end),
            'income' => $totals['collections'],
            'expenses' => $totals['disbursements'],
            'net' => $totals['net'],
            'unallocated' => $totals['unallocated'],
            // Every collection not yet verified, in any month.
            'waiting' => ['entries' => (int) $waiting->entries, 'total' => round((float) $waiting->total, 2)],
            'allocation' => $this->finance->funds($start, $end),
            'income_by_category' => array_map(fn ($t) => ['category' => $t['category'], 'total' => $t['total']], $this->finance->byType($start, $end)),
            'trend' => $this->finance->months($first->subMonths(5), $first->addMonth()),
        ]);
    }

    #[OA\Get(
        path: '/api/secretary/finance/report',
        summary: 'A monthly, quarterly, or annual financial report',
        description: 'period=monthly (month=YYYY-MM) | quarterly (year, quarter=1..4) | annual (year).',
        tags: ['Staff'],
        responses: [new OA\Response(response: 200, description: 'The report'), new OA\Response(response: 422, description: 'Invalid period')],
    )]
    public function report(Request $request): JsonResponse
    {
        $tz = StaffReports::timezone();
        $period = $request->validate(['period' => ['required', Rule::in(['monthly', 'quarterly', 'annual'])]])['period'];
        $data = $request->validate(match ($period) {
            'monthly' => ['month' => ['required', 'date_format:Y-m']],
            'quarterly' => ['year' => ['required', 'integer', 'between:2000,2100'], 'quarter' => ['required', 'integer', 'between:1,4']],
            'annual' => ['year' => ['required', 'integer', 'between:2000,2100']],
        });

        [$first, $months, $title, $label] = match ($period) {
            'monthly' => (function () use ($data, $tz) {
                $m = CarbonImmutable::createFromFormat('!Y-m', $data['month'], $tz);

                return [$m, 1, 'Monthly financial report', $m->format('F Y')];
            })(),
            'quarterly' => (function () use ($data, $tz) {
                $m = CarbonImmutable::create((int) $data['year'], ((int) $data['quarter'] - 1) * 3 + 1, 1, 0, 0, 0, $tz);

                return [$m, 3, 'Quarterly financial report', "Q{$data['quarter']} {$data['year']} ({$m->format('F')} to {$m->addMonths(2)->format('F')})"];
            })(),
            'annual' => [CarbonImmutable::create((int) $data['year'], 1, 1, 0, 0, 0, $tz), 12, 'Annual financial report', "January to December {$data['year']}"],
        };
        $after = $first->addMonths($months);
        [$start, $end] = [$first->toDateString(), $after->toDateString()];
        $totals = $this->finance->totals($start, $end);

        $collections = Offering::query()->with(['recordedBy', 'verifiedBy'])
            ->where('received_on', '>=', $start)->where('received_on', '<', $end)
            ->orderBy('received_on')->orderBy('created_at')->get()
            ->map(fn (Offering $o) => [
                'date' => $o->received_on->toDateString(),
                'type' => $o->category,
                'description' => $o->description,
                'amount' => (float) $o->amount,
                'recorded_by' => DisplayName::of($o->recordedBy),
                'verified_by' => $o->isVerified() ? DisplayName::of($o->verifiedBy) : null,
            ]);
        $names = array_column(FundAllocation::funds(), 'name', 'key');
        $disbursements = Expense::query()->withCount('receipts')
            ->where('spent_on', '>=', $start)->where('spent_on', '<', $end)
            ->orderBy('spent_on')->orderBy('created_at')->get()
            ->map(fn (Expense $e) => [
                'date' => $e->spent_on->toDateString(),
                'fund' => $names[$e->fund_key] ?? $e->fund_name,
                'description' => $e->description,
                'payee' => $e->payee,
                'reference_no' => $e->reference_no,
                'approved_by' => $e->approved_by,
                'receipts' => (int) $e->receipts_count,
                'amount' => (float) $e->amount,
            ]);

        return response()->json([
            'title' => $title,
            'period' => $label,
            'from' => $start,
            'to' => $after->subDay()->toDateString(),
            'currency' => 'PHP',
            'summary' => [
                ...$totals,
                'opening_balance' => $this->finance->balanceBefore($start),
                'closing_balance' => $this->finance->balanceBefore($end),
            ],
            'by_type' => $this->finance->byType($start, $end),
            'funds' => $this->finance->funds($start, $end),
            'months' => $months > 1 ? $this->finance->months($first, $after) : [],
            'collections' => $collections->values(),
            'disbursements' => $disbursements->values(),
        ]);
    }
}
