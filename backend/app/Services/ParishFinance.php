<?php

namespace App\Services;

use App\Models\Expense;
use App\Models\Offering;
use App\Models\OfferingAllocation;
use App\Models\User;
use App\Support\FundAllocation;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The parish's money, for Financial Management. Collections are income;
 * disbursements (the expenses table) are what was paid out of a fund.
 *
 * A collection counts toward the funds once a second person verifies it: its
 * split by the fund percentages is then fixed in offering_allocations. Until
 * then it is "unallocated". A fund's balance carries over from month to month:
 * everything allocated to it, less everything paid out of it.
 *
 * Periods are [start, end) as Y-m-d parish days. All amounts are pesos.
 */
class ParishFinance
{
    /**
     * Marks a collection verified and fixes its split among the current funds.
     */
    public function verify(Offering $offering, User $by): void
    {
        DB::transaction(function () use ($offering, $by) {
            $funds = FundAllocation::funds();
            $shares = FundAllocation::split((float) $offering->amount, $funds);
            $offering->allocations()->delete();
            foreach ($funds as $f) {
                $offering->allocations()->create([
                    'fund_key' => $f['key'],
                    'fund_name' => $f['name'],
                    'percent' => $f['percent'],
                    'amount' => $shares[$f['key']],
                ]);
            }
            $offering->forceFill(['verified_by_user_id' => $by->user_id, 'verified_at' => now()])->save();
        });
    }

    /**
     * Takes a collection back to unverified, so it can be corrected; its split is undone.
     */
    public function reopen(Offering $offering): void
    {
        DB::transaction(function () use ($offering) {
            $offering->allocations()->delete();
            $offering->forceFill(['verified_by_user_id' => null, 'verified_at' => null])->save();
        });
        $offering->unsetRelation('allocations');
    }

    /**
     * How a collection divides among the funds: its fixed split once verified,
     * or what the current percentages would give until then.
     *
     * @return list<array{fund_key: string, fund_name: string, percent: float, amount: float}>
     */
    public function breakdown(Offering $offering): array
    {
        if ($offering->isVerified()) {
            return $offering->allocations->sortByDesc('amount')->map(fn (OfferingAllocation $a) => [
                'fund_key' => $a->fund_key,
                'fund_name' => $a->fund_name,
                'percent' => (float) $a->percent,
                'amount' => (float) $a->amount,
            ])->values()->all();
        }
        $funds = FundAllocation::funds();
        $shares = FundAllocation::split((float) $offering->amount, $funds);

        return collect($funds)->map(fn (array $f) => [
            'fund_key' => $f['key'],
            'fund_name' => $f['name'],
            'percent' => $f['percent'],
            'amount' => $shares[$f['key']],
        ])->sortByDesc('amount')->values()->all();
    }

    /**
     * Money in and out over the period.
     *
     * @return array{collections: float, collection_entries: int, verified: float, unallocated: float, unverified_entries: int, disbursements: float, disbursement_entries: int, net: float}
     */
    public function totals(string $start, string $end): array
    {
        $in = Offering::query()->where('received_on', '>=', $start)->where('received_on', '<', $end)
            ->selectRaw('count(*) as entries, coalesce(sum(amount), 0) as total')
            ->selectRaw('count(*) filter (where verified_at is null) as unverified_entries')
            ->selectRaw('coalesce(sum(amount) filter (where verified_at is null), 0) as unverified')
            ->toBase()->first();
        $out = Expense::query()->where('spent_on', '>=', $start)->where('spent_on', '<', $end)
            ->selectRaw('count(*) as entries, coalesce(sum(amount), 0) as total')->toBase()->first();

        $collections = round((float) $in->total, 2);
        $unallocated = round((float) $in->unverified, 2);
        $disbursements = round((float) $out->total, 2);

        return [
            'collections' => $collections,
            'collection_entries' => (int) $in->entries,
            'verified' => round($collections - $unallocated, 2),
            'unallocated' => $unallocated,
            'unverified_entries' => (int) $in->unverified_entries,
            'disbursements' => $disbursements,
            'disbursement_entries' => (int) $out->entries,
            'net' => round($collections - $disbursements, 2),
        ];
    }

    /**
     * Cash on hand at the start of a day: the opening balance, plus everything received before it, less everything paid out before it.
     */
    public function balanceBefore(string $day): float
    {
        $in = (float) Offering::query()->where('received_on', '<', $day)->sum('amount');
        $out = (float) Expense::query()->where('spent_on', '<', $day)->sum('amount');

        return round(FundAllocation::openingBalance() + $in - $out, 2);
    }

    /**
     * Each fund over the period: its share, what was allocated to it and paid out
     * of it, what remains or was overspent, and its running balance at the end.
     * Funds since removed from the allocation still show while they hold money or spending.
     *
     * @return list<array{key: string, name: string, percent: ?float, allocated: float, spent: float, remaining: float, excess: float, balance: float}>
     */
    public function funds(string $start, string $end): array
    {
        $allocated = $this->allocatedByFund($start, $end);
        $spent = $this->spentByFund($start, $end);
        $allocatedToDate = $this->allocatedByFund(null, $end);
        $spentToDate = $this->spentByFund(null, $end);

        $current = collect(FundAllocation::funds())->map(fn (array $f) => ['key' => $f['key'], 'name' => $f['name'], 'percent' => $f['percent']]);
        $known = $current->pluck('key')->all();
        $removed = $allocatedToDate->keys()->merge($spentToDate->keys())->unique()->diff($known)
            ->map(fn (string $key) => [
                'key' => $key,
                'name' => ($allocatedToDate->get($key) ?? $spentToDate->get($key))->fund_name,
                'percent' => null,
            ]);

        return $current->concat($removed)->map(function (array $f) use ($allocated, $spent, $allocatedToDate, $spentToDate) {
            $in = round((float) ($allocated->get($f['key'])->total ?? 0), 2);
            $out = round((float) ($spent->get($f['key'])->total ?? 0), 2);

            return [
                ...$f,
                'allocated' => $in,
                'spent' => $out,
                'remaining' => round($in - $out, 2),
                'excess' => round(max(0, $out - $in), 2),
                'balance' => round((float) ($allocatedToDate->get($f['key'])->total ?? 0) - (float) ($spentToDate->get($f['key'])->total ?? 0), 2),
            ];
        })->values()->all();
    }

    /**
     * Collections by type over the period, largest first.
     *
     * @return list<array{category: string, entries: int, total: float}>
     */
    public function byType(string $start, string $end): array
    {
        return Offering::query()->where('received_on', '>=', $start)->where('received_on', '<', $end)
            ->selectRaw('category, count(*) as entries, sum(amount) as total')->groupBy('category')->orderByDesc('total')->get()
            ->map(fn ($r) => ['category' => $r->category, 'entries' => (int) $r->entries, 'total' => round((float) $r->total, 2)])->values()->all();
    }

    /**
     * Month by month over the period.
     *
     * @return list<array{month: string, collections: float, disbursements: float, net: float}>
     */
    public function months(CarbonImmutable $start, CarbonImmutable $end): array
    {
        $in = Offering::query()->where('received_on', '>=', $start->toDateString())->where('received_on', '<', $end->toDateString())
            ->selectRaw("to_char(received_on, 'YYYY-MM') as month, sum(amount) as total")->groupBy('month')->pluck('total', 'month');
        $out = Expense::query()->where('spent_on', '>=', $start->toDateString())->where('spent_on', '<', $end->toDateString())
            ->selectRaw("to_char(spent_on, 'YYYY-MM') as month, sum(amount) as total")->groupBy('month')->pluck('total', 'month');

        $rows = [];
        for ($m = $start; $m < $end; $m = $m->addMonth()) {
            $key = $m->format('Y-m');
            $c = round((float) ($in[$key] ?? 0), 2);
            $d = round((float) ($out[$key] ?? 0), 2);
            $rows[] = ['month' => $key, 'collections' => $c, 'disbursements' => $d, 'net' => round($c - $d, 2)];
        }

        return $rows;
    }

    /**
     * @return Collection<string, object{fund_key: string, fund_name: string, total: string}>
     */
    private function allocatedByFund(?string $start, string $end): Collection
    {
        $q = OfferingAllocation::query()
            ->join('offerings', 'offerings.offering_id', '=', 'offering_allocations.offering_id')
            ->where('offerings.received_on', '<', $end)
            ->when($start, fn (Builder $q) => $q->where('offerings.received_on', '>=', $start));

        return $q->groupBy('offering_allocations.fund_key')
            ->selectRaw('offering_allocations.fund_key, max(offering_allocations.fund_name) as fund_name, sum(offering_allocations.amount) as total')
            ->toBase()->get()->keyBy('fund_key');
    }

    /**
     * @return Collection<string, object{fund_key: string, fund_name: string, total: string}>
     */
    private function spentByFund(?string $start, string $end): Collection
    {
        return Expense::query()->where('spent_on', '<', $end)
            ->when($start, fn (Builder $q) => $q->where('spent_on', '>=', $start))
            ->groupBy('fund_key')
            ->selectRaw('fund_key, max(fund_name) as fund_name, sum(amount) as total')
            ->toBase()->get()->keyBy('fund_key');
    }
}
