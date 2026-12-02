<?php

namespace App\Http\Controllers\Finance;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Services\FinanceService;
use App\Support\Tenant;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ExpenseController extends Controller
{
    public function __construct(protected FinanceService $finance) {}

    public function index(Request $request)
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);
        $from = $request->input('from', today()->startOfMonth()->toDateString());
        $to = $request->input('to', today()->toDateString());

        $rows = Expense::with('category:id,name', 'creator:id,name')
            ->whereBetween('expense_date', [$from, $to])
            ->when($request->category_id, fn ($q, $c) => $q->where('expense_category_id', $c))
            ->when($request->search, fn ($q, $s) => $q->where(fn ($q) => $q->where('voucher_no', 'like', "%{$s}%")
                ->orWhere('paid_to', 'like', "%{$s}%")->orWhere('description', 'like', "%{$s}%")->orWhere('reference_no', 'like', "%{$s}%")))
            ->orderByDesc('expense_date')->orderByDesc('id')->get();

        return [
            'from' => $from,
            'to' => $to,
            'total' => round((float) $rows->sum('amount'), 2),
            'cash' => round((float) $rows->where('payment_method', 'cash')->sum('amount'), 2),
            'by_category' => $rows->groupBy(fn ($e) => $e->category?->name)->map(fn ($g) => round((float) $g->sum('amount'), 2))->sortDesc(),
            'rows' => $rows,
        ];
    }

    public function store(Request $request)
    {
        $e = $this->finance->addExpense($this->validated($request), $request->user()->id);
        AuditLog::record('expense.created', $e);

        return response()->json($e->load('category:id,name'), 201);
    }

    public function update(Request $request, Expense $expense)
    {
        $data = $this->validated($request);
        if ($data['payment_method'] !== 'cash' && empty($data['reference_no'])) {
            throw ValidationException::withMessages(['reference_no' => 'Reference / transaction # is required for non-cash payments.']);
        }
        $expense->update($data);
        AuditLog::record('expense.updated', $expense, $expense->getChanges());

        return $expense->load('category:id,name');
    }

    public function destroy(Expense $expense)
    {
        $expense->delete();
        AuditLog::record('expense.deleted', null, ['voucher' => $expense->voucher_no, 'amount' => $expense->amount]);

        return response()->noContent();
    }

    protected function validated(Request $request): array
    {
        return $request->validate([
            'expense_date' => ['required', 'date', 'before_or_equal:today'],
            'expense_category_id' => ['required', Rule::exists('expense_categories', 'id')->where('hospital_id', Tenant::id())],
            'amount' => ['required', 'numeric', 'gt:0'],
            'paid_to' => ['nullable', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:255'],
            'payment_method' => ['required', Rule::in(config('hms.payment_methods'))],
            'reference_no' => ['nullable', 'string', 'max:100'],
        ]);
    }

    /* ---- categories ---- */

    public function categories()
    {
        return ExpenseCategory::withCount('expenses')->orderBy('name')->get();
    }

    public function importDefaults()
    {
        $this->finance->importDefaultCategories();

        return $this->categories();
    }

    public function storeCategory(Request $request)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:80', Rule::unique('expense_categories')->where('hospital_id', Tenant::id())]]);

        return response()->json(ExpenseCategory::create($data), 201);
    }

    public function updateCategory(Request $request, ExpenseCategory $category)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80', Rule::unique('expense_categories')->where('hospital_id', Tenant::id())->ignore($category->id)],
            'is_active' => ['boolean'],
        ]);
        $category->update($data);

        return $category;
    }

    public function destroyCategory(ExpenseCategory $category)
    {
        if ($category->expenses()->exists()) {
            $category->update(['is_active' => false]);

            return response()->json(['message' => 'Category has expenses, so it was deactivated.']);
        }
        $category->delete();

        return response()->noContent();
    }
}
