<?php

return [
    /*
    | Modules the platform super admin can switch on/off per hospital.
    | key => label. Frontend menu and API middleware both use these keys.
    */
    'modules' => [
        'opd' => 'Reception / OPD & Tokens',
        'doctor_share' => 'Doctor Share & Referrals',
        'laboratory' => 'Laboratory',
        'pharmacy' => 'Medical Store / Pharmacy',
        'hrm' => 'HRM & Payroll',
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
        'receptionist' => ['opd', 'laboratory', 'reports'], // books lab tests; results are lab/admin only
        'doctor' => ['opd', 'doctor_share'], // doctor sees only his own earnings
        'lab' => ['laboratory'],
        'pharmacist' => ['pharmacy'],
        'accountant' => ['opd', 'laboratory', 'pharmacy', 'doctor_share', 'reports'],
        'hr' => ['hrm'],
    ],

    'payment_methods' => ['cash', 'card', 'bank', 'online'],
];
