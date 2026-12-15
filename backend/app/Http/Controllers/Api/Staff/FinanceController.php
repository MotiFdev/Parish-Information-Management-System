<?php

namespace App\Http\Controllers\Api\Staff;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\Offering;
use App\Services\StaffReports;
use App\Support\FundAllocation;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

/**
 * Collections & Funds: the month's income and expenses, the fund balance,
 * and how the month's collections divide among the funds against what each
 * fund has spent. All amounts are in Philippine pesos.
 */
class FinanceController extends Controller
{
    #[OA\Get(
        path: '/api/secretary/finance',
        summary: 'The financial summary and fund allocation for one month (month as YYYY-MM)',
        tags: ['Staff'],
        responses: [new OA\Response(response: 200, description: 'Summary, income by category, and each fund’s allocated, spent, and remaining amounts')],
    )]
    public function show(Request $request): JsonResponse
    {
        $tz = StaffReports::timezone();
        $data = $request->validate(['month' => ['nullable', 'date_format:Y-m']]);
        $month = $data['month'] ?? CarbonImmutable::now($tz)->format('Y-m');
        $start = CarbonImmutable::createFromFormat('!Y-m', $month, $tz)->toDateString();
        $end = CarbonImmutable::createFromFormat('!Y-m', $month, $tz)->addMonth()->toDateString();

        $income = round((float) Offering::query()->where('received_on', '>=', $start)->where('received_on', '<', $end)->sum('amount'), 2);
        $spentByFund = Expense::query()->where('spent_on', '>=', $start)->where('spent_on', '<', $end)
            ->selectRaw('fund_key, max(fund_name) as fund_name, sum(amount) as total')->groupBy('fund_key')->get()->toBase()
            ->keyBy('fund_key');
        $expenses = round((float) $spentByFund->sum('total'), 2);

        // The balance at the end of the month: the opening balance plus everything received, less everything spent, up to then.
        $receivedToDate = (float) Offering::query()->where('received_on', '<', $end)->sum('amount');
        $spentToDate = (float) Expense::query()->where('spent_on', '<', $end)->sum('amount');
        $balance = round(FundAllocation::openingBalance() + $receivedToDate - $spentToDate, 2);

        $funds = FundAllocation::funds();
        $shares = FundAllocation::split($income, $funds);
        $allocation = array_map(function (array $f) use ($shares, $spentByFund) {
            $spent = round((float) ($spentByFund->get($f['key'])->total ?? 0), 2);

            return [
                'key' => $f['key'],
                'name' => $f['name'],
                'percent' => $f['percent'],
                'allocated' => $shares[$f['key']],
                'spent' => $spent,
                'remaining' => round($shares[$f['key']] - $spent, 2),
            ];
        }, $funds);
        // Spending charged to a fund that has since been removed still counts; it shows with no share.
        foreach ($spentByFund->except(array_column($funds, 'key')) as $key => $row) {
            $allocation[] = [
                'key' => $key,
                'name' => $row->fund_name,
                'percent' => null,
                'allocated' => 0.0,
                'spent' => round((float) $row->total, 2),
                'remaining' => -round((float) $row->total, 2),
            ];
        }

        $byCategory = Offering::query()->where('received_on', '>=', $start)->where('received_on', '<', $end)
            ->selectRaw('category, sum(amount) as total')->groupBy('category')->orderByDesc('total')->get()
            ->map(fn ($r) => ['category' => $r->category, 'total' => round((float) $r->total, 2)])->values();

        return response()->json([
            'month' => $month,
            'currency' => 'PHP',
            'opening_balance' => FundAllocation::openingBalance(),
            'fund_balance' => $balance,
            'income' => $income,
            'expenses' => $expenses,
            'net' => round($income - $expenses, 2),
            'allocation' => $allocation,
            'income_by_category' => $byCategory,
        ]);
    }
}
