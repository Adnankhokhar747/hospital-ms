<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\Hospital\DoctorController;
use App\Http\Controllers\Hospital\DoctorShareController;
use App\Http\Controllers\Hospital\LabOrderController;
use App\Http\Controllers\Hospital\LabTestController;
use App\Http\Controllers\Hospital\PatientController;
use App\Http\Controllers\Hospital\ReportController;
use App\Http\Controllers\Hospital\UserController;
use App\Http\Controllers\Hospital\VisitController;
use App\Http\Controllers\Finance\ExpenseController;
use App\Http\Controllers\Finance\FinanceController;
use App\Http\Controllers\Hrm\AdvanceController;
use App\Http\Controllers\Hrm\AttendanceController;
use App\Http\Controllers\Hrm\EmployeeController;
use App\Http\Controllers\Hrm\HrmReportController;
use App\Http\Controllers\Hrm\HrSetupController;
use App\Http\Controllers\Hrm\LeaveController;
use App\Http\Controllers\Hrm\PayrollController;
use App\Http\Controllers\PdfController;
use App\Http\Controllers\Pharmacy\MedicineController;
use App\Http\Controllers\Pharmacy\PharmacyReportController;
use App\Http\Controllers\Pharmacy\PurchaseController;
use App\Http\Controllers\Pharmacy\SaleController;
use App\Http\Controllers\Pharmacy\SupplierController;
use App\Http\Controllers\Assets\AssetController;
use App\Http\Controllers\Hospital\SubscriptionController;
use App\Http\Controllers\Platform\BillingController;
use App\Http\Controllers\Platform\HospitalController;
use App\Http\Controllers\Hospital\AnalyticsController;
use App\Http\Controllers\Hospital\PrescriptionController;
use App\Http\Controllers\Hospital\SettingsController;
use App\Http\Controllers\Ipd\IpdController;
use App\Http\Controllers\Panel\PanelController;
use App\Http\Controllers\LicenseController;
use App\Http\Controllers\PublicReportController;
use App\Http\Controllers\PublicSiteController;
use App\Http\Controllers\Platform\InquiryController;
use Illuminate\Support\Facades\Route;

Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:10,1,login');

// public website: company details + plans, "request a demo" form
// (each throttle has its own prefix: without one Laravel shares a single counter per IP across routes)
Route::get('public/site', [PublicSiteController::class, 'site'])->middleware('throttle:60,1,site');
Route::post('public/inquiries', [PublicSiteController::class, 'inquiry'])->middleware('throttle:3,1,inquiry');

// offline (LAN) installs: license status, first-run activation, renewal (no login — only signed keys are accepted)
Route::get('license/status', [LicenseController::class, 'status']);
Route::post('license/activate', [LicenseController::class, 'activate'])->middleware('throttle:10,1,license');
Route::post('license/renew', [LicenseController::class, 'renew'])->middleware('throttle:10,1,license');

// patient opens his lab report from the QR code (no login; secret token in the link)
Route::get('public/lab-report/{token}', [PublicReportController::class, 'lab'])->middleware('throttle:30,1,report');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('auth/me', [AuthController::class, 'me']);
    Route::post('auth/logout', [AuthController::class, 'logout']);
    Route::post('auth/change-password', [AuthController::class, 'changePassword']);

    /*
    | Platform (super admin): hospitals, modules, limits
    */
    Route::prefix('platform')->middleware('super_admin')->group(function () {
        Route::get('meta', [HospitalController::class, 'meta']);
        Route::get('dashboard', [HospitalController::class, 'dashboard']);
        Route::get('hospitals', [HospitalController::class, 'index']);
        Route::post('hospitals', [HospitalController::class, 'store']);
        Route::get('hospitals/{hospital}', [HospitalController::class, 'show']);
        Route::put('hospitals/{hospital}', [HospitalController::class, 'update']);
        Route::patch('hospitals/{hospital}/status', [HospitalController::class, 'setStatus']);
        Route::post('hospitals/{hospital}/reset-admin-password', [HospitalController::class, 'resetAdminPassword']);
        Route::delete('hospitals/{hospital}', [HospitalController::class, 'destroy']);
        Route::post('hospitals/{hospital}/offline-license', [HospitalController::class, 'offlineLicense']);

        // leads from the public website
        Route::get('inquiries', [InquiryController::class, 'index']);
        Route::get('inquiries/pending', [InquiryController::class, 'pending']);
        Route::get('inquiries/{inquiry}', [InquiryController::class, 'show']);
        Route::patch('inquiries/{inquiry}', [InquiryController::class, 'update']);
        Route::delete('inquiries/{inquiry}', [InquiryController::class, 'destroy']);

        // billing: plans, invoices, payments, subscription expiry
        Route::get('billing/summary', [BillingController::class, 'summary']);
        Route::get('plans', [BillingController::class, 'plans']);
        Route::post('plans', [BillingController::class, 'storePlan']);
        Route::put('plans/{plan}', [BillingController::class, 'updatePlan']);
        Route::delete('plans/{plan}', [BillingController::class, 'destroyPlan']);
        Route::post('hospitals/{hospital}/apply-plan', [BillingController::class, 'applyPlan']);
        Route::get('hospitals/{hospital}/invoice-quote', [BillingController::class, 'quote']);
        Route::get('invoices', [BillingController::class, 'invoices']);
        Route::post('invoices', [BillingController::class, 'storeInvoice']);
        Route::post('invoices/generate-due', [BillingController::class, 'generateDue']);
        Route::get('invoices/{invoice}', [BillingController::class, 'showInvoice']);
        Route::post('invoices/{invoice}/cancel', [BillingController::class, 'cancelInvoice']);
        Route::post('invoices/{invoice}/payments', [BillingController::class, 'pay']);
        Route::delete('payments/{payment}', [BillingController::class, 'destroyPayment']);
        Route::get('settings', [BillingController::class, 'settings']);
        Route::put('settings', [BillingController::class, 'saveSettings']);
    });

    /*
    | Hospital side (every query auto-scoped to the user's hospital)
    */
    Route::middleware('hospital')->group(function () {
        Route::get('dashboard', [ReportController::class, 'dashboard']);
        Route::get('meta', fn () => [
            'roles' => collect(config('hms.roles'))->map(fn ($l, $k) => ['key' => $k, 'label' => $l])->values(),
            'payment_methods' => config('hms.payment_methods'),
        ]);

        Route::middleware('role:hospital_admin')->group(function () {
            Route::apiResource('users', UserController::class)->except('show');
            Route::get('settings', [SettingsController::class, 'show']);
            Route::put('settings', [SettingsController::class, 'update']);
            Route::get('activity', [SettingsController::class, 'activity']);
        });
        Route::get('dashboard/analytics', AnalyticsController::class)->middleware('role:hospital_admin,accountant');

        // Patients & doctor list are shared by every patient-facing module (lab desk / pharmacy counter too)
        Route::middleware('module:opd,laboratory,pharmacy')->group(function () {
            Route::get('doctors', [DoctorController::class, 'index']);
            Route::get('doctors/{doctor}', [DoctorController::class, 'show']);
            Route::get('patients', [PatientController::class, 'index']);
            Route::post('patients', [PatientController::class, 'store']);
            Route::get('patients/{patient}', [PatientController::class, 'show']);
            Route::put('patients/{patient}', [PatientController::class, 'update']);
            Route::get('patients/{patient}/ledger', [PatientController::class, 'ledger']);
            Route::post('patients/{patient}/payments', [PatientController::class, 'payment']);
            Route::get('panel-options', [PanelController::class, 'options']);
        });

        Route::middleware('module:opd')->group(function () {
            Route::middleware('role:hospital_admin')->group(function () {
                Route::post('doctors', [DoctorController::class, 'store']);
                Route::put('doctors/{doctor}', [DoctorController::class, 'update']);
                Route::delete('doctors/{doctor}', [DoctorController::class, 'destroy']);
            });

            Route::get('visits', [VisitController::class, 'index']);
            Route::get('visits/quote', [VisitController::class, 'quote']);
            Route::get('visits/queue', [VisitController::class, 'queue']);
            Route::post('visits', [VisitController::class, 'store']);
            Route::get('visits/{visit}', [VisitController::class, 'show']);
            Route::patch('visits/{visit}/status', [VisitController::class, 'updateStatus']);

            // prescriptions (doctor writes, everyone at the front desk can view / reprint)
            Route::get('visits/{visit}/prescription', [PrescriptionController::class, 'forVisit']);
            Route::put('visits/{visit}/prescription', [PrescriptionController::class, 'save']);
            Route::get('prescriptions', [PrescriptionController::class, 'index']);
            Route::get('prescriptions/medicines', [PrescriptionController::class, 'medicines']);
            Route::get('prescriptions/lab-tests', [PrescriptionController::class, 'labTests']);
            Route::get('prescriptions/{prescription}', [PrescriptionController::class, 'show']);
        });

        Route::prefix('ipd')->middleware('module:ipd')->group(function () {
            Route::get('meta', [IpdController::class, 'meta']);
            Route::get('board', [IpdController::class, 'board']);
            Route::get('wards', [IpdController::class, 'wards']);
            Route::get('admissions', [IpdController::class, 'index']);
            Route::get('admissions/{admission}', [IpdController::class, 'show']);
            Route::put('admissions/{admission}', [IpdController::class, 'update']); // details + discharge summary (doctor too)

            Route::middleware('role:hospital_admin,receptionist,accountant')->group(function () {
                Route::post('admissions', [IpdController::class, 'store']);
                Route::post('admissions/{admission}/charges', [IpdController::class, 'addCharge']);
                Route::delete('admissions/{admission}/charges/{charge}', [IpdController::class, 'removeCharge']);
                Route::post('admissions/{admission}/payments', [IpdController::class, 'pay']);
                Route::post('admissions/{admission}/transfer', [IpdController::class, 'transfer']);
                Route::post('admissions/{admission}/discharge', [IpdController::class, 'discharge']);
            });
            Route::middleware('role:hospital_admin')->group(function () {
                Route::post('admissions/{admission}/cancel', [IpdController::class, 'cancel']);
                Route::post('wards', [IpdController::class, 'storeWard']);
                Route::put('wards/{ward}', [IpdController::class, 'updateWard']);
                Route::delete('wards/{ward}', [IpdController::class, 'destroyWard']);
                Route::post('beds', [IpdController::class, 'storeBeds']);
                Route::put('beds/{bed}', [IpdController::class, 'updateBed']);
                Route::delete('beds/{bed}', [IpdController::class, 'destroyBed']);
            });
        });

        Route::prefix('panels')->middleware(['module:panels', 'role:hospital_admin,accountant'])->group(function () {
            Route::get('/', [PanelController::class, 'index']);
            Route::post('/', [PanelController::class, 'store']);
            Route::get('{panel}', [PanelController::class, 'show']);
            Route::put('{panel}', [PanelController::class, 'update']);
            Route::delete('{panel}', [PanelController::class, 'destroy'])->middleware('role:hospital_admin');
            Route::get('{panel}/statement', [PanelController::class, 'statement']);
            Route::post('{panel}/payments', [PanelController::class, 'pay']);
            Route::delete('{panel}/entries/{entry}', [PanelController::class, 'destroyEntry'])->middleware('role:hospital_admin');
        });

        Route::prefix('doctor-share')->middleware('module:doctor_share')->group(function () {
            Route::get('me', [DoctorShareController::class, 'me'])->middleware('role:doctor');
            // statement/earnings: admin & accountant for any doctor, doctor login for himself (checked in controller)
            Route::get('doctors/{doctor}/statement', [DoctorShareController::class, 'statement']);
            Route::get('doctors/{doctor}/earnings', [DoctorShareController::class, 'earnings']);

            Route::middleware('role:hospital_admin,accountant')->group(function () {
                Route::get('summary', [DoctorShareController::class, 'summary']);
                Route::get('payouts', [DoctorShareController::class, 'payouts']);
                Route::post('payouts', [DoctorShareController::class, 'storePayout']);
                Route::get('payouts/{payout}', [DoctorShareController::class, 'showPayout']);
            });
            Route::delete('payouts/{payout}', [DoctorShareController::class, 'destroyPayout'])->middleware('role:hospital_admin');
        });

        Route::prefix('lab')->middleware('module:laboratory')->group(function () {
            Route::get('tests', [LabTestController::class, 'index']);
            Route::get('tests/categories', [LabTestController::class, 'categories']);
            Route::get('tests/{test}', [LabTestController::class, 'show']);
            Route::middleware('role:hospital_admin')->group(function () {
                Route::post('tests', [LabTestController::class, 'store']);
                Route::post('tests/import-defaults', [LabTestController::class, 'importDefaults']);
                Route::put('tests/{test}', [LabTestController::class, 'update']);
                Route::delete('tests/{test}', [LabTestController::class, 'destroy']);
            });

            Route::get('orders', [LabOrderController::class, 'index']);
            Route::post('orders', [LabOrderController::class, 'store']);
            Route::get('orders/{order}', [LabOrderController::class, 'show']);
            Route::post('orders/{order}/payments', [LabOrderController::class, 'payment']);
            Route::post('orders/{order}/cancel', [LabOrderController::class, 'cancel']);
            Route::post('orders/{order}/collect', [LabOrderController::class, 'collect']);
            Route::put('orders/{order}/items/{item}/results', [LabOrderController::class, 'saveResults']);
            Route::post('orders/{order}/items/{item}/verify', [LabOrderController::class, 'verify']);
        });

        Route::prefix('pharmacy')->middleware('module:pharmacy')->group(function () {
            // read: admin, pharmacist, accountant
            Route::get('dashboard', [PharmacyReportController::class, 'dashboard']);
            Route::get('medicines', [MedicineController::class, 'index']);
            Route::get('medicines/{medicine}', [MedicineController::class, 'show']);
            Route::get('medicines/{medicine}/stock-card', [MedicineController::class, 'stockCard']);
            Route::get('suppliers', [SupplierController::class, 'index']);
            Route::get('suppliers/{supplier}/ledger', [SupplierController::class, 'ledger']);
            Route::get('supplier-payments', [SupplierController::class, 'payments']);
            Route::post('supplier-payments', [SupplierController::class, 'pay'])->middleware('role:hospital_admin,accountant,pharmacist');
            Route::get('purchases', [PurchaseController::class, 'index']);
            Route::get('purchases/{purchase}', [PurchaseController::class, 'show']);
            Route::get('purchase-returns', [PurchaseController::class, 'returns']);
            Route::get('sales', [SaleController::class, 'index']);
            Route::get('sales/{sale}', [SaleController::class, 'show']);
            Route::get('sale-returns', [SaleController::class, 'returns']);
            Route::get('prescriptions', [PrescriptionController::class, 'index']);
            Route::get('prescriptions/{prescription}', [PrescriptionController::class, 'show']);
            Route::prefix('reports')->group(function () {
                Route::get('sales', [PharmacyReportController::class, 'sales']);
                Route::get('stock', [PharmacyReportController::class, 'stock']);
                Route::get('expiry', [PharmacyReportController::class, 'expiry']);
                Route::get('purchases', [PharmacyReportController::class, 'purchases']);
                Route::get('payables', [PharmacyReportController::class, 'payables']);
            });

            // stock-changing work: admin & pharmacist
            Route::middleware('role:hospital_admin,pharmacist')->group(function () {
                Route::get('pos-search', [MedicineController::class, 'posSearch']);
                Route::get('prescriptions/{prescription}/pos', [PrescriptionController::class, 'pos']);
                Route::post('medicines', [MedicineController::class, 'store']);
                Route::put('medicines/{medicine}', [MedicineController::class, 'update']);
                Route::delete('medicines/{medicine}', [MedicineController::class, 'destroy']);
                Route::post('batches/{batch}/adjust', [MedicineController::class, 'adjust']);
                Route::post('suppliers', [SupplierController::class, 'store']);
                Route::put('suppliers/{supplier}', [SupplierController::class, 'update']);
                Route::post('purchases', [PurchaseController::class, 'store']);
                Route::post('purchase-returns', [PurchaseController::class, 'storeReturn']);
                Route::post('sales', [SaleController::class, 'store']);
                Route::post('sales/{sale}/returns', [SaleController::class, 'storeReturn']);
            });
        });

        Route::prefix('hrm')->middleware('module:hrm')->group(function () {
            // read: admin, HR, accountant
            Route::get('dashboard', [HrmReportController::class, 'dashboard']);
            Route::get('meta', [EmployeeController::class, 'meta']);
            Route::get('setup', [HrSetupController::class, 'index']);
            Route::get('employees', [EmployeeController::class, 'index']);
            Route::get('employees/{employee}', [EmployeeController::class, 'show']);
            Route::get('employees/{employee}/leave-balance', [LeaveController::class, 'balance']);
            Route::get('attendance', [AttendanceController::class, 'day']);
            Route::get('attendance/sheet', [AttendanceController::class, 'sheet']);
            Route::get('leaves', [LeaveController::class, 'index']);
            Route::get('advances', [AdvanceController::class, 'index']);
            Route::get('payroll', [PayrollController::class, 'index']);
            Route::get('payroll/{run}', [PayrollController::class, 'show']);
            Route::get('payslips/{slip}', [PayrollController::class, 'slip']);
            Route::prefix('reports')->group(function () {
                Route::get('payments', [HrmReportController::class, 'payments']);
                Route::get('department-cost', [HrmReportController::class, 'departmentCost']);
                Route::get('leave-balances', [HrmReportController::class, 'leaveBalances']);
            });

            // money out: admin, HR, accountant
            Route::middleware('role:hospital_admin,hr,accountant')->group(function () {
                Route::post('advances', [AdvanceController::class, 'store']);
                Route::post('payroll/{run}/pay', [PayrollController::class, 'pay']);
            });

            // staff records, attendance, leave, payroll preparation: admin & HR
            Route::middleware('role:hospital_admin,hr')->group(function () {
                Route::post('setup/defaults', [HrSetupController::class, 'importDefaults']);
                Route::post('departments', [HrSetupController::class, 'storeDepartment']);
                Route::put('departments/{department}', [HrSetupController::class, 'updateDepartment']);
                Route::delete('departments/{department}', [HrSetupController::class, 'destroyDepartment']);
                Route::post('leave-types', [HrSetupController::class, 'storeLeaveType']);
                Route::put('leave-types/{leaveType}', [HrSetupController::class, 'updateLeaveType']);
                Route::delete('leave-types/{leaveType}', [HrSetupController::class, 'destroyLeaveType']);
                Route::post('holidays', [HrSetupController::class, 'storeHoliday']);
                Route::delete('holidays/{holiday}', [HrSetupController::class, 'destroyHoliday']);

                Route::post('employees', [EmployeeController::class, 'store']);
                Route::put('employees/{employee}', [EmployeeController::class, 'update']);
                Route::delete('employees/{employee}', [EmployeeController::class, 'destroy']);
                Route::post('attendance', [AttendanceController::class, 'mark']);
                Route::post('leaves', [LeaveController::class, 'store']);
                Route::post('leaves/{leave}/approve', [LeaveController::class, 'approve']);
                Route::post('leaves/{leave}/reject', [LeaveController::class, 'reject']);
                Route::post('leaves/{leave}/cancel', [LeaveController::class, 'cancel']);
                Route::post('payroll/generate', [PayrollController::class, 'generate']);
                Route::post('payroll/{run}/finalize', [PayrollController::class, 'finalize']);
                Route::post('payroll/{run}/reopen', [PayrollController::class, 'reopen']);
                Route::delete('payroll/{run}', [PayrollController::class, 'destroy']);
                Route::put('payslips/{slip}', [PayrollController::class, 'updateSlip']);
            });
            Route::delete('advances/{advance}', [AdvanceController::class, 'destroy'])->middleware('role:hospital_admin');
            Route::get('payslips/{slip}/pdf', [PdfController::class, 'payslip']);
        });

        // Finance: expenses, profit & loss, cash flow (hospital admin + accountant)
        Route::prefix('finance')->middleware('module:finance')->group(function () {
            Route::get('expenses', [ExpenseController::class, 'index']);
            Route::post('expenses', [ExpenseController::class, 'store']);
            Route::put('expenses/{expense}', [ExpenseController::class, 'update']);
            Route::delete('expenses/{expense}', [ExpenseController::class, 'destroy'])->middleware('role:hospital_admin');
            Route::get('categories', [ExpenseController::class, 'categories']);
            Route::post('categories', [ExpenseController::class, 'storeCategory']);
            Route::post('categories/defaults', [ExpenseController::class, 'importDefaults']);
            Route::put('categories/{category}', [ExpenseController::class, 'updateCategory']);
            Route::delete('categories/{category}', [ExpenseController::class, 'destroyCategory']);
            Route::get('profit-loss', [FinanceController::class, 'profitLoss']);
            Route::get('trend', [FinanceController::class, 'trend']);
            Route::get('cash-flow', [FinanceController::class, 'cashFlow']);
            Route::get('pdf/profit-loss', [PdfController::class, 'profitLoss']);
            Route::get('pdf/expenses', [PdfController::class, 'expenses']);
        });

        // Fixed assets: furniture, machines, equipment (hospital admin + accountant)
        Route::prefix('assets')->middleware('module:assets')->group(function () {
            Route::get('meta', [AssetController::class, 'meta']);
            Route::get('summary', [AssetController::class, 'summary']);
            Route::get('/', [AssetController::class, 'index']);
            Route::post('/', [AssetController::class, 'store']);
            Route::post('categories', [AssetController::class, 'storeCategory']);
            Route::post('categories/defaults', [AssetController::class, 'importDefaults']);
            Route::put('categories/{category}', [AssetController::class, 'updateCategory']);
            Route::delete('categories/{category}', [AssetController::class, 'destroyCategory'])->middleware('role:hospital_admin');
            Route::get('{asset}', [AssetController::class, 'show'])->whereNumber('asset');
            Route::put('{asset}', [AssetController::class, 'update'])->whereNumber('asset');
            Route::delete('{asset}', [AssetController::class, 'destroy'])->whereNumber('asset')->middleware('role:hospital_admin');
            Route::post('{asset}/dispose', [AssetController::class, 'dispose'])->whereNumber('asset');
            Route::post('{asset}/maintenance', [AssetController::class, 'storeMaintenance'])->whereNumber('asset');
            Route::delete('{asset}/maintenance/{maintenance}', [AssetController::class, 'destroyMaintenance'])->whereNumber('asset');
        });

        // Own subscription & platform invoices (read-only)
        Route::middleware('role:hospital_admin,accountant')->group(function () {
            Route::get('subscription', [SubscriptionController::class, 'show']);
            Route::get('subscription/invoices/{invoice}', [SubscriptionController::class, 'invoice']);
        });

        Route::prefix('reports')->middleware('module:reports')->group(function () {
            Route::get('lab-tests', [ReportController::class, 'labTests']);
            Route::get('daily-cash', [ReportController::class, 'dailyCash']);
            Route::get('daily-cash/pdf', [PdfController::class, 'dailyCash']);
            Route::get('doctor-opd', [ReportController::class, 'doctorOpd']);
            Route::get('referrals', [ReportController::class, 'referrals']);
            Route::get('dues', [ReportController::class, 'dues']);
        });
    });
});
