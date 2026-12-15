<?php

namespace App\Http\Controllers\Api\Staff;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\StaffReports;
use App\Support\DisplayName;
use App\Support\FundAllocation;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use OpenApi\Attributes as OA;

/**
 * The expenses ledger: what the parish spent, each entry charged to one fund
 * of the collection allocation. Every change is in the audit log.
 */
class ExpenseController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    #[OA\Get(path: '/api/secretary/expenses', summary: 'Expenses in a month range (from, to as YYYY-MM), newest first', tags: ['Staff'], responses: [new OA\Response(response: 200, description: 'data and total')])]
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['from' => ['required', 'date_format:Y-m'], 'to' => ['required', 'date_format:Y-m', 'after_or_equal:from']], [
            'to.after_or_equal' => 'The start month is after the end month.',
        ]);
        $tz = StaffReports::timezone();
        $start = CarbonImmutable::createFromFormat('!Y-m', $data['from'], $tz);
        $end = CarbonImmutable::createFromFormat('!Y-m', $data['to'], $tz)->addMonth();

        $rows = Expense::query()->with('recordedBy')
            ->where('spent_on', '>=', $start->toDateString())->where('spent_on', '<', $end->toDateString())
            ->orderByDesc('spent_on')->orderByDesc('created_at')
            ->get();
        $names = $this->fundNames();

        return response()->json([
            'data' => $rows->map(fn (Expense $e) => $this->present($e, $names))->values(),
            'total' => (float) $rows->sum('amount'),
        ]);
    }

    #[OA\Post(path: '/api/secretary/expenses', summary: 'Record an expense', tags: ['Staff'], responses: [new OA\Response(response: 201, description: 'The new entry'), new OA\Response(response: 422, description: 'Invalid')])]
    public function store(Request $request): JsonResponse
    {
        /** @var User $me */
        $me = $request->user();
        $expense = Expense::query()->create([...$this->validated($request), 'recorded_by_user_id' => $me->user_id]);

        $this->audit->log('EXPENSE_RECORDED', 'expenses', $expense->expense_id, $me, $this->auditDetails($expense));

        return response()->json(['expense' => $this->present($expense->load('recordedBy'), $this->fundNames())], 201);
    }

    #[OA\Patch(path: '/api/secretary/expenses/{expense}', summary: 'Edit an expense', tags: ['Staff'], responses: [new OA\Response(response: 200, description: 'The entry'), new OA\Response(response: 422, description: 'Invalid')])]
    public function update(Request $request, Expense $expense): JsonResponse
    {
        /** @var User $me */
        $me = $request->user();
        $fields = ['fund_name', 'description', 'payee', 'reference_no', 'amount', 'spent_on'];
        $before = $expense->only($fields);
        $expense->fill($this->validated($request, $expense));
        $changes = collect($expense->getDirty())->only($fields)->keys()->mapWithKeys(fn ($k) => [$k => [
            'field' => str_replace('_', ' ', $k),
            'from' => $this->auditValue($before[$k] ?? null),
            'to' => $this->auditValue($expense->{$k}),
        ]])->all();
        $expense->save();

        if ($changes) {
            $this->audit->log('EXPENSE_UPDATED', 'expenses', $expense->expense_id, $me, [...$this->auditDetails($expense), 'changes' => $changes]);
        }

        return response()->json(['expense' => $this->present($expense->load('recordedBy'), $this->fundNames())]);
    }

    #[OA\Delete(path: '/api/secretary/expenses/{expense}', summary: 'Delete an expense entered by mistake', tags: ['Staff'], responses: [new OA\Response(response: 204, description: 'Deleted')])]
    public function destroy(Request $request, Expense $expense): JsonResponse
    {
        /** @var User $me */
        $me = $request->user();
        $details = $this->auditDetails($expense);
        $expense->delete();
        $this->audit->log('EXPENSE_DELETED', 'expenses', $expense->expense_id, $me, $details);

        return response()->json(null, 204);
    }

    /**
     * An entry may keep a fund that has since been removed from the allocation; new entries must use a current one.
     *
     * @return array{fund_key: string, fund_name: string, description: string, payee: ?string, reference_no: ?string, amount: string, spent_on: string}
     */
    private function validated(Request $request, ?Expense $existing = null): array
    {
        $today = CarbonImmutable::now(StaffReports::timezone())->toDateString();
        $names = $this->fundNames();
        $allowed = array_keys($names);
        if ($existing) {
            $allowed[] = $existing->fund_key;
        }
        $data = $request->validate([
            'fund_key' => ['required', 'string', Rule::in($allowed)],
            'description' => ['required', 'string', 'max:255'],
            'payee' => ['nullable', 'string', 'max:120'],
            'reference_no' => ['nullable', 'string', 'max:60'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:99999999.99', 'decimal:0,2'],
            'spent_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:'.$today],
        ], [
            'fund_key.required' => 'Choose the fund this was paid from.',
            'fund_key.in' => 'Choose one of the funds in Settings > Fund allocation.',
            'description.required' => 'Say what the money was spent on.',
            'amount.required' => 'Enter the amount in pesos.',
            'amount.min' => 'Enter an amount above zero.',
            'amount.decimal' => 'Use at most two decimal places.',
            'spent_on.required' => 'Choose the day it was paid.',
            'spent_on.before_or_equal' => 'Choose today or an earlier day.',
        ]);
        $blank = fn (?string $v) => filled($v) ? trim($v) : null;

        return [
            'fund_key' => $data['fund_key'],
            'fund_name' => $names[$data['fund_key']] ?? $existing?->fund_name ?? $data['fund_key'],
            'description' => trim($data['description']),
            'payee' => $blank($data['payee'] ?? null),
            'reference_no' => $blank($data['reference_no'] ?? null),
            'amount' => (string) $data['amount'],
            'spent_on' => $data['spent_on'],
        ];
    }

    /**
     * @return array<string, string> fund key => current name
     */
    private function fundNames(): array
    {
        return array_column(FundAllocation::funds(), 'name', 'key');
    }

    /**
     * @param  array<string, string>  $names
     * @return array<string, mixed>
     */
    private function present(Expense $e, array $names): array
    {
        return [
            'id' => $e->expense_id,
            'fund_key' => $e->fund_key,
            'fund_name' => $names[$e->fund_key] ?? $e->fund_name,
            // False once the fund is taken out of the allocation; the entry keeps its old name.
            'fund_current' => isset($names[$e->fund_key]),
            'description' => $e->description,
            'payee' => $e->payee,
            'reference_no' => $e->reference_no,
            'amount' => (float) $e->amount,
            'spent_on' => $e->spent_on->toDateString(),
            'recorded_by' => DisplayName::of($e->recordedBy),
            'recorded_at' => $e->created_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, string>
     */
    private function auditDetails(Expense $e): array
    {
        return [
            'subject' => "{$e->description} ({$e->fund_name}), {$e->spent_on->format('M j, Y')}",
            'note' => '₱'.number_format((float) $e->amount, 2),
        ];
    }

    private function auditValue(mixed $v): string
    {
        return $v instanceof \DateTimeInterface ? $v->format('Y-m-d') : (string) ($v ?? '');
    }
}
