<?php

namespace App\Http\Controllers\Api\Staff;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\ExpenseReceipt;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\RecordRequests;
use App\Services\StaffReports;
use App\Support\DisplayName;
use App\Support\FundAllocation;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use OpenApi\Attributes as OA;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Disbursements: what the parish paid out, each charged to one fund of the
 * collection allocation, with who authorized it and its receipts. Every change
 * is in the audit log.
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

        $rows = Expense::query()->with(['recordedBy', 'receipts'])
            ->where('spent_on', '>=', $start->toDateString())->where('spent_on', '<', $end->toDateString())
            ->orderByDesc('spent_on')->orderByDesc('created_at')
            ->get();
        $names = $this->fundNames();

        return response()->json([
            'data' => $rows->map(fn (Expense $e) => $this->present($e, $names))->values(),
            'total' => (float) $rows->sum('amount'),
            // Suggestions for "Authorized by": the parish priests on the system.
            'approvers' => User::query()->where('is_active', true)->whereHas('role', fn ($q) => $q->where('role_name', UserRole::ParishPriest->value))
                ->get()->map(fn (User $u) => DisplayName::of($u))->filter()->values(),
        ]);
    }

    #[OA\Post(path: '/api/secretary/expenses', summary: 'Record an expense', tags: ['Staff'], responses: [new OA\Response(response: 201, description: 'The new entry'), new OA\Response(response: 422, description: 'Invalid')])]
    public function store(Request $request): JsonResponse
    {
        /** @var User $me */
        $me = $request->user();
        $expense = Expense::query()->create([...$this->validated($request), 'recorded_by_user_id' => $me->user_id]);

        $this->audit->log('EXPENSE_RECORDED', 'expenses', $expense->expense_id, $me, $this->auditDetails($expense));

        return response()->json(['expense' => $this->present($expense->load(['recordedBy', 'receipts']), $this->fundNames())], 201);
    }

    #[OA\Patch(path: '/api/secretary/expenses/{expense}', summary: 'Edit an expense', tags: ['Staff'], responses: [new OA\Response(response: 200, description: 'The entry'), new OA\Response(response: 422, description: 'Invalid')])]
    public function update(Request $request, Expense $expense): JsonResponse
    {
        /** @var User $me */
        $me = $request->user();
        $fields = ['fund_name', 'description', 'payee', 'reference_no', 'amount', 'spent_on', 'approved_by'];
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

        return response()->json(['expense' => $this->present($expense->load(['recordedBy', 'receipts']), $this->fundNames())]);
    }

    #[OA\Delete(path: '/api/secretary/expenses/{expense}', summary: 'Delete an expense entered by mistake', tags: ['Staff'], responses: [new OA\Response(response: 204, description: 'Deleted')])]
    public function destroy(Request $request, Expense $expense): JsonResponse
    {
        /** @var User $me */
        $me = $request->user();
        $details = $this->auditDetails($expense);
        $paths = $expense->receipts()->pluck('file_path');
        $expense->delete();
        $paths->each(fn (string $path) => Storage::disk(RecordRequests::disk())->delete($path));
        $this->audit->log('EXPENSE_DELETED', 'expenses', $expense->expense_id, $me, $details);

        return response()->json(null, 204);
    }

    #[OA\Post(path: '/api/secretary/expenses/{expense}/receipts', summary: 'Attach a receipt, invoice, or voucher (PDF, JPG, or PNG)', tags: ['Staff'], responses: [new OA\Response(response: 201, description: 'The disbursement with its receipts'), new OA\Response(response: 422, description: 'Invalid file')])]
    public function addReceipt(Request $request, Expense $expense): JsonResponse
    {
        $file = $request->validate(['file' => ['required', ...RecordRequests::fileRules()]], [
            'file.required' => 'Choose a receipt to upload.',
            'file.mimes' => 'Upload a PDF, JPG, or PNG file.',
            'file.max' => 'The file is too large.',
        ])['file'];
        if ($expense->receipts()->count() >= 10) {
            return response()->json(['message' => 'A disbursement keeps at most 10 receipts.'], 422);
        }
        /** @var User $me */
        $me = $request->user();
        $ext = strtolower($file->getClientOriginalExtension() ?: $file->extension() ?: 'bin');
        $path = $file->storeAs("receipts/{$expense->expense_id}", Str::uuid().'.'.$ext, ['disk' => RecordRequests::disk()]);
        if ($path === false) {
            throw new \RuntimeException('The file could not be saved.');
        }
        $receipt = $expense->receipts()->create([
            'file_name' => Str::limit($file->getClientOriginalName(), 250, ''),
            'file_path' => $path,
            'file_type' => (string) ($file->getMimeType() ?? $file->getClientMimeType()),
            'file_size' => (int) $file->getSize(),
            'uploaded_by_user_id' => $me->user_id,
        ]);
        $this->audit->log('RECEIPT_ADDED', 'expenses', $expense->expense_id, $me, [...$this->auditDetails($expense), 'file' => $receipt->file_name]);

        return response()->json(['expense' => $this->present($expense->load(['recordedBy', 'receipts']), $this->fundNames())], 201);
    }

    #[OA\Delete(path: '/api/secretary/expenses/{expense}/receipts/{receipt}', summary: 'Remove a receipt uploaded by mistake', tags: ['Staff'], responses: [new OA\Response(response: 200, description: 'The disbursement with its receipts')])]
    public function removeReceipt(Request $request, Expense $expense, ExpenseReceipt $receipt): JsonResponse
    {
        abort_unless($receipt->expense_id === $expense->expense_id, 404);
        /** @var User $me */
        $me = $request->user();
        Storage::disk(RecordRequests::disk())->delete($receipt->file_path);
        $receipt->delete();
        $this->audit->log('RECEIPT_REMOVED', 'expenses', $expense->expense_id, $me, [...$this->auditDetails($expense), 'file' => $receipt->file_name]);

        return response()->json(['expense' => $this->present($expense->load(['recordedBy', 'receipts']), $this->fundNames())]);
    }

    #[OA\Get(path: '/api/secretary/expenses/{expense}/receipts/{receipt}/link', summary: 'A short-lived link to view a receipt', tags: ['Staff'], responses: [new OA\Response(response: 200, description: 'url')])]
    public function receiptLink(Expense $expense, ExpenseReceipt $receipt): JsonResponse
    {
        abort_unless($receipt->expense_id === $expense->expense_id, 404);
        $minutes = max(1, (int) config('record_requests.link_minutes'));

        return response()->json(['url' => URL::temporarySignedRoute('expense-receipts.file', now()->addMinutes($minutes), ['receipt' => $receipt->receipt_id])]);
    }

    /** Serves a receipt to a signed link from receiptLink. */
    public function receiptFile(ExpenseReceipt $receipt): StreamedResponse
    {
        $disk = Storage::disk(RecordRequests::disk());
        abort_unless($disk->exists($receipt->file_path), 404);

        return $disk->response($receipt->file_path, $receipt->file_name, [
            'Content-Type' => $receipt->file_type,
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ], 'inline');
    }

    /**
     * An entry may keep a fund that has since been removed from the allocation; new entries must use a current one.
     *
     * @return array{fund_key: string, fund_name: string, description: string, payee: ?string, reference_no: ?string, approved_by: string, amount: string, spent_on: string}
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
            'approved_by' => ['required', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:99999999.99', 'decimal:0,2'],
            'spent_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:'.$today],
        ], [
            'fund_key.required' => 'Choose the fund this was paid from.',
            'approved_by.required' => 'Enter who authorized this disbursement.',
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
            'approved_by' => trim($data['approved_by']),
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
            'approved_by' => $e->approved_by,
            'receipts' => $e->receipts->map(fn (ExpenseReceipt $r) => [
                'id' => $r->receipt_id,
                'file_name' => $r->file_name,
                'file_type' => $r->file_type,
                'file_size' => $r->file_size,
            ])->values(),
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
