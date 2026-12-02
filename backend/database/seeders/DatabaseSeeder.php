<?php

namespace Database\Seeders;

use App\Models\Attendance;
use App\Models\Department;
use App\Models\Doctor;
use App\Models\Employee;
use App\Models\Hospital;
use App\Models\User;
use App\Models\Medicine;
use App\Models\Supplier;
use App\Services\FinanceService;
use App\Services\HrmService;
use App\Services\LabService;
use App\Services\PharmacyService;
use App\Support\Tenant;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // Platform super admin (controls all hospitals). CHANGE THIS PASSWORD after first login.
        User::updateOrCreate(['email' => 'admin@platform.test'], [
            'name' => 'Platform Admin',
            'password' => 'admin12345',
            'role' => 'super_admin',
        ]);

        // Subscription plans the platform sells
        $all = array_keys(config('hms.modules'));
        foreach ([
            ['Basic', 'Reception, tokens and reports for a small clinic', 5000, 1, ['opd', 'doctor_share', 'reports'], 5, 10000, 15, 5],
            ['Standard', 'Clinic + laboratory + medical store', 12000, 1, ['opd', 'doctor_share', 'laboratory', 'pharmacy', 'reports'], 15, 50000, 50, 15],
            ['Premium', 'Every module incl. HR, finance and assets', 25000, 1, $all, 50, null, 200, 40],
            ['Premium Yearly', 'Premium billed yearly (2 months free)', 250000, 12, $all, 50, null, 200, 40],
        ] as [$name, $desc, $price, $months, $mods, $doc, $pat, $emp, $usr]) {
            \App\Models\Plan::updateOrCreate(['name' => $name], [
                'description' => $desc, 'price' => $price, 'billing_months' => $months, 'modules' => $mods,
                'max_doctors' => $doc, 'max_patients' => $pat, 'max_employees' => $emp, 'max_users' => $usr,
            ]);
        }
        $premium = \App\Models\Plan::where('name', 'Premium')->first();
        foreach (['company_name' => 'HMS Cloud', 'address' => 'Office 5, Tech Park, Lahore', 'phone' => '0300-1112233',
            'bank_details' => "Bank: Demo Bank Ltd
Title: HMS Cloud
IBAN: PK00DEMO0000000000000000"] as $k => $v) {
            \App\Models\PlatformSetting::firstOrCreate(['key' => $k], ['value' => $v]);
        }

        // Demo hospital with all modules
        $hospital = Hospital::updateOrCreate(['code' => 'DEMO'], [
            'name' => 'Demo Hospital',
            'phone' => '0300-0000000',
            'address' => 'Main Road, City',
            'status' => 'active',
            'subscription_expires_at' => today()->subMonth()->endOfMonth()->toDateString(), // moved on by the paid invoices below
            'modules' => array_keys(config('hms.modules')),
            'max_doctors' => 20,
            'max_patients' => 50000,
            'max_employees' => 100,
            'max_users' => 25,
            'plan_id' => $premium->id,
            'billing_price' => 25000,
            'billing_months' => 1,
            'subscription_started_at' => today()->subMonths(2)->toDateString(),
        ]);

        User::updateOrCreate(['email' => 'admin@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Demo Admin', 'password' => 'demo12345', 'role' => 'hospital_admin',
        ]);
        User::updateOrCreate(['email' => 'reception@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Reception Desk', 'password' => 'demo12345', 'role' => 'receptionist',
        ]);

        $doctors = [
            ['name' => 'Dr. Ahmed Khan', 'specialization' => 'General Physician', 'room_no' => '1', 'consultation_fee' => 1000, 'followup_fee' => 500, 'followup_days' => 7, 'opd_share_value' => 60],
            ['name' => 'Dr. Sara Ali', 'specialization' => 'Gynecologist', 'room_no' => '2', 'consultation_fee' => 1500, 'followup_fee' => 700, 'followup_days' => 10, 'opd_share_value' => 70],
            ['name' => 'Dr. Usman Raza', 'specialization' => 'Child Specialist', 'room_no' => '3', 'consultation_fee' => 1200, 'followup_fee' => 600, 'followup_days' => 7, 'opd_share_value' => 65],
        ];
        foreach ($doctors as $d) {
            Doctor::withoutGlobalScopes()->updateOrCreate(
                ['hospital_id' => $hospital->id, 'name' => $d['name']],
                $d + ['type' => 'internal', 'opd_share_type' => 'percent', 'referral_share_type' => 'percent', 'referral_share_value' => 5]
            );
        }
        User::updateOrCreate(['email' => 'accounts@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Accountant', 'password' => 'demo12345', 'role' => 'accountant',
        ]);
        // Doctor login linked to Dr. Ahmed: sees his own queue and "My Earnings"
        $docUser = User::updateOrCreate(['email' => 'ahmed@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Dr. Ahmed Khan', 'password' => 'demo12345', 'role' => 'doctor',
        ]);
        Doctor::withoutGlobalScopes()->where('hospital_id', $hospital->id)->where('name', 'Dr. Ahmed Khan')->update(['user_id' => $docUser->id]);

        Doctor::withoutGlobalScopes()->updateOrCreate(
            ['hospital_id' => $hospital->id, 'name' => 'Dr. Bilal (Outside Clinic)'],
            ['type' => 'external', 'specialization' => 'GP', 'referral_share_type' => 'percent', 'referral_share_value' => 10,
                'lab_share_type' => 'percent', 'lab_share_value' => 20]
        );
        Doctor::withoutGlobalScopes()->where('hospital_id', $hospital->id)->where('type', 'internal')
            ->update(['lab_share_type' => 'percent', 'lab_share_value' => 10]);

        User::updateOrCreate(['email' => 'lab@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Lab Technician', 'password' => 'demo12345', 'role' => 'lab',
        ]);

        User::updateOrCreate(['email' => 'pharmacy@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'Pharmacist', 'password' => 'demo12345', 'role' => 'pharmacist',
        ]);

        // Standard lab test list for the demo hospital
        Tenant::set($hospital);
        app(LabService::class)->importDefaults();

        // Demo medical store: a supplier, some medicines and one opening purchase
        if (! Medicine::exists()) {
            $supplier = Supplier::create(['name' => 'Demo Pharma Distributors', 'phone' => '0300-1111111']);
            $meds = [
                // name, generic, form, strength, company, pack, reorder, cost/unit, sale/unit, qty
                ['Panadol', 'Paracetamol', 'Tablet', '500mg', 'GSK', 200, 100, 1.6, 2.2, 1000],
                ['Brufen', 'Ibuprofen', 'Tablet', '400mg', 'Abbott', 100, 50, 3.5, 4.8, 500],
                ['Augmentin', 'Amoxicillin + Clavulanate', 'Tablet', '625mg', 'GSK', 6, 30, 42, 55, 120],
                ['Flagyl', 'Metronidazole', 'Tablet', '400mg', 'Sanofi', 100, 50, 2.1, 3, 400],
                ['Risek', 'Omeprazole', 'Capsule', '20mg', 'Getz', 14, 28, 14, 19, 140],
                ['Calpol Syrup', 'Paracetamol', 'Syrup', '120mg/5ml', 'GSK', 1, 10, 75, 98, 40],
                ['ORS Sachet', 'Oral rehydration salts', 'Sachet', '', 'Searle', 20, 40, 18, 25, 200],
                ['Ceftriaxone Inj', 'Ceftriaxone', 'Injection', '1g', 'Bosch', 1, 10, 180, 240, 30],
                ['Glucophage', 'Metformin', 'Tablet', '500mg', 'Merck', 50, 50, 3, 4.2, 300],
                ['Ventolin Inhaler', 'Salbutamol', 'Inhaler', '100mcg', 'GSK', 1, 5, 380, 480, 12],
            ];
            $items = [];
            foreach ($meds as $i => [$name, $generic, $form, $strength, $company, $pack, $reorder, $cost, $sale, $qty]) {
                $m = Medicine::create([
                    'name' => $name, 'generic_name' => $generic, 'form' => $form, 'strength' => $strength ?: null,
                    'manufacturer' => $company, 'pack_size' => $pack, 'reorder_level' => $reorder,
                    'purchase_price' => $cost, 'sale_price' => $sale, 'rack' => 'A'.($i + 1),
                ]);
                $items[] = [
                    'medicine_id' => $m->id, 'batch_no' => 'B'.(2600 + $i), 'qty' => $qty, 'bonus_qty' => 0,
                    'expiry_date' => now()->addMonths($i === 4 ? 1 : 18)->toDateString(), // one batch near expiry for the report
                    'purchase_price' => $cost, 'sale_price' => $sale,
                ];
            }
            $admin = User::where('email', 'admin@demo.test')->first();
            app(PharmacyService::class)->purchase(['supplier_id' => $supplier->id, 'invoice_no' => 'OPENING', 'items' => $items], $admin->id);
        }
        // HRM: HR login, departments, leave types, a few staff with last month's attendance
        User::updateOrCreate(['email' => 'hr@demo.test'], [
            'hospital_id' => $hospital->id, 'name' => 'HR Manager', 'password' => 'demo12345', 'role' => 'hr',
        ]);
        app(HrmService::class)->importDefaults();
        if (! Employee::exists()) {
            $dept = Department::pluck('id', 'name');
            $staff = [
                // name, department, designation, basic, house rent, medical, duty start
                ['Ayesha Bibi', 'Nursing', 'Staff Nurse', 35000, 8000, 2000, '08:00'],
                ['Kashif Mehmood', 'Reception', 'Receptionist', 28000, 5000, 1500, '09:00'],
                ['Imran Ali', 'Laboratory', 'Lab Technician', 40000, 8000, 2000, '08:00'],
                ['Naveed Akhtar', 'Pharmacy', 'Pharmacist', 45000, 9000, 2000, '09:00'],
                ['Shabbir Hussain', 'Security', 'Security Guard', 25000, 3000, 1000, '20:00'],
            ];
            $lastMonth = now()->subMonthNoOverflow()->startOfMonth();
            foreach ($staff as $i => [$name, $d, $designation, $basic, $rent, $medical, $duty]) {
                $e = Employee::create([
                    'emp_code' => 'EMP-'.str_pad((string) ($i + 1), 4, '0', STR_PAD_LEFT), 'name' => $name, 'department_id' => $dept[$d] ?? null,
                    'designation' => $designation, 'employment_type' => 'permanent', 'join_date' => now()->subYears(1 + $i)->toDateString(),
                    'status' => 'active', 'basic_salary' => $basic, 'duty_start' => $duty, 'phone' => '0300-55500'.($i + 10),
                    'gender' => $i === 0 ? 'female' : 'male',
                ]);
                $e->components()->createMany([
                    ['name' => 'House Rent', 'type' => 'allowance', 'amount' => $rent],
                    ['name' => 'Medical', 'type' => 'allowance', 'amount' => $medical],
                    ['name' => 'EOBI', 'type' => 'deduction', 'amount' => 370],
                ]);
                // last month: present every day, Sundays off, a few absences / lates for the payroll demo
                foreach (\Carbon\CarbonPeriod::create($lastMonth, $lastMonth->copy()->endOfMonth()) as $day) {
                    $status = $day->isSunday() ? 'off' : 'present';
                    if ($i === 1 && in_array($day->day, [5, 18])) $status = 'absent';
                    if ($i === 4 && in_array($day->day, [3, 10, 11, 24])) $status = 'late';
                    if ($i === 2 && $day->day === 12) $status = 'half_day';
                    Attendance::create(['employee_id' => $e->id, 'hospital_id' => $hospital->id, 'date' => $day->toDateString(), 'status' => $status]);
                }
            }
        }

        // Finance: standard expense heads and a few running expenses this month
        $finance = app(FinanceService::class);
        $finance->importDefaultCategories();
        if (! \App\Models\Expense::exists()) {
            $cat = \App\Models\ExpenseCategory::pluck('id', 'name');
            $accounts = User::where('email', 'accounts@demo.test')->first();
            foreach ([
                ['Electricity', 18500, 'bank', 'LESCO-NOV', 'LESCO', 'Electricity bill'],
                ['Cleaning & Laundry', 3200, 'cash', null, 'City Laundry', 'Bed sheets & uniforms'],
                ['Stationery & Printing', 1450, 'cash', null, 'Al-Noor Stationers', 'Token slips & registers'],
            ] as [$c, $amt, $method, $ref, $to, $desc]) {
                $finance->addExpense([
                    'expense_date' => today()->startOfMonth()->toDateString(), 'expense_category_id' => $cat[$c], 'amount' => $amt,
                    'payment_method' => $method, 'reference_no' => $ref, 'paid_to' => $to, 'description' => $desc,
                ], $accounts->id);
            }
        }

        // Assets: categories and a few items (furniture + machines)
        $assets = app(\App\Services\AssetService::class);
        $assets->importDefaults();
        if (! \App\Models\Asset::exists()) {
            $cat = \App\Models\AssetCategory::pluck('id', 'name');
            $dept = Department::pluck('id', 'name');
            $admin = User::where('email', 'admin@demo.test')->first();
            foreach ([
                ['Ultrasound Machine', 'Medical Equipment', 'Doctors', 'Room 2', 1, 'GE', 'Logiq P9', 'US-88231', '-14 months', 1850000, 'bank', 'TRX-5531', 100000, '+10 months', '+20 days'],
                ['Chemistry Analyzer', 'Laboratory Equipment', 'Laboratory', 'Lab', 1, 'Mindray', 'BS-240', 'MR-24011', '-8 months', 950000, 'bank', 'TRX-6120', 50000, '+4 months', '-3 days'],
                ['Patient Beds (manual)', 'Furniture & Fixtures', 'Nursing', 'Ward A', 12, 'Local', null, null, '-26 months', 360000, 'cash', null, 24000, null, null],
                ['Waiting Area Chairs', 'Furniture & Fixtures', 'Reception', 'Reception', 30, 'Interwood', null, null, '-26 months', 135000, 'cash', null, 0, null, null],
                ['Reception Computers', 'IT & Computers', 'Reception', 'Reception', 3, 'Dell', 'OptiPlex 3000', null, '-5 months', 285000, 'bank', 'TRX-7002', 15000, '+19 months', null],
                ['Diesel Generator 30 kVA', 'Electrical & Appliances', 'Administration', 'Back yard', 1, 'Perkins', '30kVA', 'PK-30-9912', '-3 years', 1200000, 'bank', 'TRX-1209', 150000, null, '+6 days'],
            ] as [$name, $c, $d, $loc, $qty, $brand, $model, $sn, $ago, $cost, $method, $ref, $salvage, $warranty, $service]) {
                $assets->create([
                    'name' => $name, 'asset_category_id' => $cat[$c], 'department_id' => $dept[$d] ?? null, 'location' => $loc,
                    'quantity' => $qty, 'brand' => $brand, 'model' => $model, 'serial_no' => $sn, 'vendor' => $brand.' Distributor',
                    'purchase_date' => today()->modify($ago)->toDateString(), 'purchase_cost' => $cost, 'payment_method' => $method,
                    'reference_no' => $ref, 'salvage_value' => $salvage, 'condition' => 'good', 'status' => 'in_use',
                    'warranty_until' => $warranty ? today()->modify($warranty)->toDateString() : null,
                    'next_service_date' => $service ? today()->modify($service)->toDateString() : null,
                ], $admin->id);
            }
        }

        Tenant::set(null);

        // Two more hospitals so the platform billing screens show "expiring" and "expired"
        foreach ([['CITY', 'City Clinic', 'Basic', 5, 'city@demo.test'], ['GREEN', 'Green Valley Hospital', 'Standard', -3, 'green@demo.test']] as [$code, $name, $planName, $days, $email]) {
            $plan = \App\Models\Plan::where('name', $planName)->first();
            $h = Hospital::updateOrCreate(['code' => $code], [
                'name' => $name, 'status' => 'active', 'phone' => '042-'.rand(3000000, 3999999), 'address' => 'Lahore',
                'subscription_expires_at' => today()->addDays($days)->toDateString(), 'subscription_started_at' => today()->subMonths(3)->toDateString(),
                'modules' => $plan->modules, 'plan_id' => $plan->id, 'billing_price' => $plan->price, 'billing_months' => 1,
                'max_doctors' => $plan->max_doctors, 'max_patients' => $plan->max_patients, 'max_employees' => $plan->max_employees, 'max_users' => $plan->max_users,
            ]);
            User::updateOrCreate(['email' => $email], ['hospital_id' => $h->id, 'name' => "{$name} Admin", 'password' => 'demo12345', 'role' => 'hospital_admin']);
        }

        // Platform invoices: last month + this month paid (expiry = end of this month), next month's renewal open
        if (! \App\Models\PlatformInvoice::exists()) {
            $billing = app(\App\Services\BillingService::class);
            $super = User::where('email', 'admin@platform.test')->first();
            foreach ([today()->subMonth(), today()] as $m) {
                $inv = $billing->createInvoice($hospital->fresh('plan'), [
                    'invoice_date' => $m->copy()->startOfMonth()->toDateString(),
                    'period_from' => $m->copy()->startOfMonth()->toDateString(),
                    'period_to' => $m->copy()->endOfMonth()->toDateString(),
                ], $super->id);
                $billing->recordPayment($inv, ['amount' => $inv->total, 'payment_method' => 'bank', 'reference_no' => 'IBFT-'.$m->format('ym'),
                    'payment_date' => $m->copy()->startOfMonth()->addDays(2)->min(today())->toDateString()], $super->id);
            }
            $billing->createInvoice($hospital->fresh('plan'), [], $super->id); // next month, unpaid
        }
    }
}
