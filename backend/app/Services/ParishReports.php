<?php

namespace App\Services;

use App\Models\Expense;
use App\Models\Offering;
use App\Models\Parishioner;
use App\Models\Sona;
use App\Support\FundAllocation;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * The parish priest's reports (section 4.2): who is in the parish directory,
 * and the money received and spent. The sacramental counts are the staff
 * report's (StaffReports::sacramentalCounts). Same shape as the staff reports.
 */
class ParishReports
{
    public const AGE_GROUPS = ['Under 18' => [0, 17], '18 to 35' => [18, 35], '36 to 59' => [36, 59], '60 and over' => [60, 200]];

    private const NOT_RECORDED = 'Not recorded';

    public function __construct(private StaffReports $staff, private ParishFinance $finance) {}

    /**
     * Parishioners in the directory today (archived people left out), by Sona, age group, or sex.
     *
     * @return array<string, mixed>
     */
    public function demographic(string $groupBy): array
    {
        $tz = StaffReports::timezone();
        $today = CarbonImmutable::now($tz);
        $people = Parishioner::query()->with('chapel')->where('is_archived', false)
            ->get(['parishioner_id', 'sex', 'date_of_birth', 'chapel_id']);
        $total = $people->count();
        $base = ['period' => 'As of '.$today->format('F j, Y'), 'note' => 'Archived parishioners are not counted.'];
        $share = fn (int $n) => $total ? number_format($n / $total * 100, 1).'%' : '0%';
        $sexOf = fn (Parishioner $p) => in_array($p->sex, ['Female', 'Male'], true) ? $p->sex : self::NOT_RECORDED;

        if ($groupBy === 'sona') {
            $groups = Sona::query()->orderBy('sona_id')->get()
                ->map(fn (Sona $s) => ['label' => $s->name, 'people' => $people->filter(fn (Parishioner $p) => $p->chapel?->sona_id === $s->sona_id)]);
            $none = $people->filter(fn (Parishioner $p) => ! $p->chapel);
            if ($none->isNotEmpty()) {
                $groups->push(['label' => 'No chapel on file', 'people' => $none]);
            }
            $row = fn (string $label, Collection $xs) => [
                $label, $xs->count(),
                $xs->filter(fn ($p) => $sexOf($p) === 'Female')->count(),
                $xs->filter(fn ($p) => $sexOf($p) === 'Male')->count(),
                $xs->filter(fn ($p) => $sexOf($p) === self::NOT_RECORDED)->count(),
            ];

            return [
                ...$base,
                'title' => 'Parishioners by Sona',
                'columns' => ['Sona', 'Parishioners', 'Female', 'Male', 'Sex not recorded'],
                'rows' => $groups->map(fn ($g) => $row($g['label'], $g['people']))->values(),
                'total' => $row('Total', $people),
                'chart' => ['title' => 'Parishioners per Sona', 'kind' => 'bars', 'items' => $groups->map(fn ($g) => ['label' => $g['label'], 'value' => $g['people']->count()])->values()],
            ];
        }

        if ($groupBy === 'age') {
            $ageOf = function (Parishioner $p) use ($today): string {
                if (! $p->date_of_birth) {
                    return self::NOT_RECORDED;
                }
                $age = (int) CarbonImmutable::parse($p->date_of_birth->toDateString())->diffInYears($today->startOfDay());
                foreach (self::AGE_GROUPS as $label => [$lo, $hi]) {
                    if ($age >= $lo && $age <= $hi) {
                        return $label;
                    }
                }

                return self::NOT_RECORDED;
            };
            $counts = $people->countBy($ageOf);
            $labels = collect(array_keys(self::AGE_GROUPS))->when(($counts[self::NOT_RECORDED] ?? 0) > 0, fn ($c) => $c->push('Birthdate not recorded'));
            $value = fn (string $l) => (int) ($counts[$l === 'Birthdate not recorded' ? self::NOT_RECORDED : $l] ?? 0);

            return [
                ...$base,
                'title' => 'Parishioners by age group',
                'columns' => ['Age group', 'Parishioners', 'Share'],
                'rows' => $labels->map(fn ($l) => [$l, $value($l), $share($value($l))])->values(),
                'total' => ['Total', $total, $total ? '100%' : '0%'],
                'chart' => ['title' => 'Parishioners per age group', 'kind' => 'bars', 'items' => $labels->map(fn ($l) => ['label' => $l, 'value' => $value($l)])->values()],
            ];
        }

        $counts = $people->countBy($sexOf);
        $labels = collect(['Female', 'Male'])->when(($counts[self::NOT_RECORDED] ?? 0) > 0, fn ($c) => $c->push(self::NOT_RECORDED));

        return [
            ...$base,
            'title' => 'Parishioners by sex',
            'columns' => ['Sex', 'Parishioners', 'Share'],
            'rows' => $labels->map(fn ($l) => [$l, (int) ($counts[$l] ?? 0), $share((int) ($counts[$l] ?? 0))])->values(),
            'total' => ['Total', $total, $total ? '100%' : '0%'],
            'chart' => ['title' => 'Parishioners by sex', 'kind' => 'bars', 'items' => $labels->map(fn ($l) => ['label' => $l, 'value' => (int) ($counts[$l] ?? 0)])->values()],
        ];
    }

    /**
     * Money received in the month range by category, largest first, and money
     * spent by fund, against each fund's share of what came in.
     *
     * @return array<string, mixed>
     */
    public function financial(string $from, string $to): array
    {
        [$start, $end, $months] = $this->staff->months($from, $to);
        [$startDay, $endDay] = [$start->toDateString(), $end->toDateString()];

        $byCategory = Offering::query()
            ->where('received_on', '>=', $startDay)->where('received_on', '<', $endDay)
            ->groupBy('category')
            ->selectRaw('category, count(*) as entries, sum(amount) as amount')
            ->get()
            ->map(fn ($r) => ['label' => $r->category, 'entries' => (int) $r->entries, 'amount' => round((float) $r->amount, 2)])
            ->sortByDesc('amount')
            ->values();
        $income = round($byCategory->sum('amount'), 2);
        $share = fn (float $n) => $income > 0 ? number_format($n / $income * 100, 1).'%' : '0%';

        $expenses = round((float) Expense::query()->where('spent_on', '>=', $startDay)->where('spent_on', '<', $endDay)->sum('amount'), 2);
        $expenseEntries = Expense::query()->where('spent_on', '>=', $startDay)->where('spent_on', '<', $endDay)->count();
        $totals = $this->finance->totals($startDay, $endDay);
        $fundRows = collect($this->finance->funds($startDay, $endDay))
            ->reject(fn ($f) => $f['percent'] === null && $f['allocated'] == 0 && $f['spent'] == 0)
            ->map(fn ($f) => [
                $f['percent'] === null ? "{$f['name']} (removed)" : $f['name'],
                $f['percent'] === null ? '—' : rtrim(rtrim(number_format($f['percent'], 2), '0'), '.').'%',
                $f['allocated'], $f['spent'], $f['remaining'],
            ]);
        // Collections not verified yet belong to no fund.
        if ($totals['unallocated'] > 0) {
            $fundRows->push(['Unallocated (not yet verified)', '—', $totals['unallocated'], 0.0, $totals['unallocated']]);
        }

        $receivedToDate = (float) Offering::query()->where('received_on', '<', $endDay)->sum('amount');
        $spentToDate = (float) Expense::query()->where('spent_on', '<', $endDay)->sum('amount');

        return [
            'title' => 'Income and expenses',
            'period' => $this->staff->periodLabel($months),
            'months' => $months->count(),
            'note' => 'Income by the day it was received (offerings ledger); expenses by the day they were paid (expenses ledger). A collection is divided among the funds once it is verified.',
            'columns' => ['Income category', 'Entries', 'Amount', 'Share'],
            'rows' => $byCategory->map(fn ($c) => [$c['label'], $c['entries'], $c['amount'], $share($c['amount'])])->values(),
            'total' => ['Total income', $byCategory->sum('entries'), $income, $income > 0 ? '100%' : '0%'],
            'money' => [2],
            'chart' => ['title' => 'Income per category', 'kind' => 'bars', 'money' => true, 'items' => $byCategory->map(fn ($c) => ['label' => $c['label'], 'value' => $c['amount']])->values()],
            'sections' => [[
                'title' => 'Expenses by fund',
                'columns' => ['Fund', 'Share', 'Allocated', 'Spent', 'Remaining'],
                'rows' => $fundRows->values(),
                'total' => ['Total', '', $income, $expenses, round($income - $expenses, 2)],
                'money' => [2, 3, 4],
            ]],
            'summary' => [
                'income' => $income,
                'expenses' => $expenses,
                'expense_entries' => $expenseEntries,
                'net' => round($income - $expenses, 2),
                'opening_balance' => FundAllocation::openingBalance(),
                'fund_balance' => round(FundAllocation::openingBalance() + $receivedToDate - $spentToDate, 2),
            ],
        ];
    }
}
