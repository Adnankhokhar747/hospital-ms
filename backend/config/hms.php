<?php

return [
    /*
    | cloud   = one server for many hospitals, run by the platform super admin (default).
    | offline = installed on a hospital's own computer (LAN, no internet); modules, limits and
    |           expiry come from a signed license key (see App\Services\LicenseService).
    */
    'mode' => env('HMS_MODE', 'cloud'),

    // offline installs keep the license, install id and backups here (outside the app folder, survives upgrades)
    'data_path' => env('HMS_DATA_PATH'),

    // backups (hms:backup): folder, and an optional second copy (USB / other drive)
    'backup' => [
        'path' => env('BACKUP_PATH'),
        'copy_to' => env('BACKUP_COPY_TO'),
    ],

    'license' => [
        // checks keys; ships with every install
        'public_key' => resource_path('license/public.pem'),
        // signs keys; only on the provider's (platform) server. NEVER copy it into an offline package.
        'private_key' => env('HMS_LICENSE_PRIVATE_KEY', storage_path('app/private/license/private.pem')),
        // days an expired offline install keeps working (with a warning) before it locks
        'grace_days' => 7,
    ],

    /*
    | Modules the platform super admin can switch on/off per hospital.
    | key => label. Frontend menu and API middleware both use these keys.
    */
    'modules' => [
        'opd' => 'Reception / OPD, Tokens & Prescriptions',
        'ipd' => 'Indoor / Admissions (IPD)',
        'panels' => 'Panel / Corporate & Insurance Billing',
        'doctor_share' => 'Doctor Share & Referrals',
        'laboratory' => 'Laboratory',
        'pharmacy' => 'Medical Store / Pharmacy',
        'hrm' => 'HRM & Payroll',
        'finance' => 'Expenses & Profit / Loss',
        'assets' => 'Assets & Equipment',
        'reports' => 'Reports',
    ],

    // Roles inside a hospital (super_admin is platform-level, hospital_id = null).
    'roles' => [
        'hospital_admin' => 'Hospital Admin',
        'receptionist' => 'Receptionist',
        'doctor' => 'Doctor',
        'lab' => 'Lab Technician',
        'pharmacist' => 'Pharmacist',
        'accountant' => 'Accountant',
        'hr' => 'HR',
    ],

    // Which modules each role may use (hospital_admin gets all enabled modules).
    'role_modules' => [
        'receptionist' => ['opd', 'ipd', 'laboratory', 'reports'], // books lab tests; results are lab/admin only
        'doctor' => ['opd', 'ipd', 'doctor_share'], // doctor sees only his own patients / earnings
        'lab' => ['laboratory'],
        'pharmacist' => ['pharmacy'],
        'accountant' => ['opd', 'laboratory', 'pharmacy', 'doctor_share', 'reports', 'hrm', 'finance', 'assets', 'ipd', 'panels'], // hrm: pays salaries & advances, read-only otherwise
        'hr' => ['hrm'],
    ],

    'payment_methods' => ['cash', 'card', 'bank', 'online'],

    'default_expense_categories' => ['Rent', 'Electricity', 'Gas', 'Water', 'Internet & Phone', 'Repair & Maintenance',
        'Cleaning & Laundry', 'Stationery & Printing', 'Medical Consumables', 'Fuel & Transport', 'Food & Refreshment', 'Marketing', 'Taxes & Fees', 'Miscellaneous'],

    // asset categories created by "Load defaults": name, type, useful life (years) for depreciation
    'default_asset_categories' => [
        ['Furniture & Fixtures', 'furniture', 10], ['Medical Equipment', 'equipment', 7], ['Laboratory Equipment', 'equipment', 7],
        ['IT & Computers', 'it', 3], ['Electrical & Appliances', 'equipment', 5], ['Office Equipment', 'equipment', 5],
        ['Vehicles & Ambulance', 'vehicle', 8], ['Building & Civil Work', 'building', 20],
    ],

    'hrm' => [
        'late_grace_minutes' => 15, // check-in later than duty start + grace = late
        'lates_per_day_deduction' => 3, // every 3 lates = 1 day salary cut (0 = never)
        'default_departments' => ['Administration', 'Reception', 'Doctors', 'Nursing', 'Laboratory', 'Pharmacy', 'Accounts', 'Housekeeping', 'Security'],
        'default_leave_types' => [
            ['name' => 'Casual Leave', 'days_per_year' => 10, 'is_paid' => true],
            ['name' => 'Sick Leave', 'days_per_year' => 8, 'is_paid' => true],
            ['name' => 'Annual Leave', 'days_per_year' => 14, 'is_paid' => true],
            ['name' => 'Unpaid Leave', 'days_per_year' => 0, 'is_paid' => false],
        ],
    ],
];
