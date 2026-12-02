<?php

namespace App\Support;

/**
 * Starter list of common tests with adult reference ranges. Each hospital can import it once
 * and then edit prices / ranges to match its own analyzer and kits.
 *
 * Parameter format: [name, unit, min, max, female_min, female_max, normal_text, result_type, options]
 */
class LabCatalog
{
    public static function defaults(): array
    {
        $n = fn ($name, $unit = null, $min = null, $max = null, $fmin = null, $fmax = null) => compact('name', 'unit', 'min', 'max', 'fmin', 'fmax') + ['text' => null, 'type' => 'numeric', 'options' => null];
        $t = fn ($name, $normal = null, $options = null) => ['name' => $name, 'unit' => null, 'min' => null, 'max' => null, 'fmin' => null, 'fmax' => null, 'text' => $normal, 'type' => 'text', 'options' => $options];
        $posneg = 'Negative,Positive';

        return [
            // Hematology
            ['code' => 'CBC', 'name' => 'Complete Blood Count (CBC)', 'category' => 'Hematology', 'sample_type' => 'Blood (EDTA)', 'price' => 600, 'params' => [
                $n('Hemoglobin', 'g/dL', 13, 17, 12, 15),
                $n('Total RBC', 'million/µL', 4.5, 5.5, 3.8, 4.8),
                $n('Hematocrit (HCT)', '%', 40, 50, 36, 46),
                $n('MCV', 'fL', 80, 100),
                $n('MCH', 'pg', 27, 32),
                $n('MCHC', 'g/dL', 32, 36),
                $n('Total WBC (TLC)', '×10³/µL', 4, 11),
                $n('Neutrophils', '%', 40, 75),
                $n('Lymphocytes', '%', 20, 45),
                $n('Monocytes', '%', 2, 10),
                $n('Eosinophils', '%', 1, 6),
                $n('Basophils', '%', 0, 1),
                $n('Platelets', '×10³/µL', 150, 400),
            ]],
            ['code' => 'HB', 'name' => 'Hemoglobin (Hb)', 'category' => 'Hematology', 'sample_type' => 'Blood (EDTA)', 'price' => 200, 'params' => [$n('Hemoglobin', 'g/dL', 13, 17, 12, 15)]],
            ['code' => 'ESR', 'name' => 'ESR', 'category' => 'Hematology', 'sample_type' => 'Blood (Citrate)', 'price' => 200, 'params' => [$n('ESR', 'mm/1st hr', 0, 15, 0, 20)]],
            ['code' => 'BG', 'name' => 'Blood Group & Rh', 'category' => 'Hematology', 'sample_type' => 'Blood (EDTA)', 'price' => 250, 'params' => [
                $t('ABO Group', null, 'A,B,AB,O'), $t('Rh Factor', null, 'Positive,Negative'),
            ]],
            ['code' => 'PT', 'name' => 'Prothrombin Time (PT/INR)', 'category' => 'Hematology', 'sample_type' => 'Blood (Citrate)', 'price' => 500, 'params' => [
                $n('PT (Patient)', 'sec', 11, 13.5), $n('PT (Control)', 'sec'), $n('INR', null, 0.8, 1.2),
            ]],

            // Biochemistry
            ['code' => 'BSR', 'name' => 'Blood Sugar Random', 'category' => 'Biochemistry', 'sample_type' => 'Blood (Fluoride)', 'price' => 150, 'params' => [$n('Glucose (Random)', 'mg/dL', 70, 140)]],
            ['code' => 'BSF', 'name' => 'Blood Sugar Fasting', 'category' => 'Biochemistry', 'sample_type' => 'Blood (Fluoride)', 'price' => 150, 'params' => [$n('Glucose (Fasting)', 'mg/dL', 70, 100)]],
            ['code' => 'HBA1C', 'name' => 'HbA1c', 'category' => 'Biochemistry', 'sample_type' => 'Blood (EDTA)', 'price' => 1200, 'params' => [$n('HbA1c', '%', 4, 5.6)]],
            ['code' => 'LFT', 'name' => 'Liver Function Tests (LFT)', 'category' => 'Biochemistry', 'sample_type' => 'Serum', 'price' => 1000, 'params' => [
                $n('Total Bilirubin', 'mg/dL', 0.1, 1.2),
                $n('Direct Bilirubin', 'mg/dL', 0, 0.3),
                $n('ALT (SGPT)', 'U/L', 0, 41, 0, 33),
                $n('AST (SGOT)', 'U/L', 0, 40, 0, 32),
                $n('Alkaline Phosphatase', 'U/L', 40, 129, 35, 104),
                $n('Total Protein', 'g/dL', 6.4, 8.3),
                $n('Albumin', 'g/dL', 3.5, 5.2),
            ]],
            ['code' => 'RFT', 'name' => 'Renal Function Tests (RFT)', 'category' => 'Biochemistry', 'sample_type' => 'Serum', 'price' => 900, 'params' => [
                $n('Urea', 'mg/dL', 15, 45),
                $n('Creatinine', 'mg/dL', 0.7, 1.3, 0.6, 1.1),
                $n('Uric Acid', 'mg/dL', 3.5, 7.2, 2.6, 6),
                $n('Sodium', 'mmol/L', 135, 145),
                $n('Potassium', 'mmol/L', 3.5, 5.1),
                $n('Chloride', 'mmol/L', 98, 107),
            ]],
            ['code' => 'LIPID', 'name' => 'Lipid Profile', 'category' => 'Biochemistry', 'sample_type' => 'Serum (Fasting)', 'price' => 1200, 'params' => [
                $n('Total Cholesterol', 'mg/dL', null, 200),
                $n('Triglycerides', 'mg/dL', null, 150),
                $n('HDL Cholesterol', 'mg/dL', 40, null, 50, null),
                $n('LDL Cholesterol', 'mg/dL', null, 100),
                $n('VLDL', 'mg/dL', 5, 40),
            ]],
            ['code' => 'CRP', 'name' => 'C-Reactive Protein (CRP)', 'category' => 'Biochemistry', 'sample_type' => 'Serum', 'price' => 700, 'params' => [$n('CRP', 'mg/L', 0, 6)]],
            ['code' => 'CA', 'name' => 'Serum Calcium', 'category' => 'Biochemistry', 'sample_type' => 'Serum', 'price' => 400, 'params' => [$n('Calcium', 'mg/dL', 8.6, 10.2)]],
            ['code' => 'VITD', 'name' => 'Vitamin D (25-OH)', 'category' => 'Biochemistry', 'sample_type' => 'Serum', 'price' => 2500, 'params' => [$n('25-OH Vitamin D', 'ng/mL', 30, 100)]],

            // Hormones
            ['code' => 'TFT', 'name' => 'Thyroid Profile (T3, T4, TSH)', 'category' => 'Hormones', 'sample_type' => 'Serum', 'price' => 1800, 'params' => [
                $n('T3', 'ng/mL', 0.8, 2), $n('T4', 'µg/dL', 5.1, 14.1), $n('TSH', 'µIU/mL', 0.27, 4.2),
            ]],
            ['code' => 'TSH', 'name' => 'TSH', 'category' => 'Hormones', 'sample_type' => 'Serum', 'price' => 800, 'params' => [$n('TSH', 'µIU/mL', 0.27, 4.2)]],

            // Serology
            ['code' => 'HBSAG', 'name' => 'HBsAg (Hepatitis B)', 'category' => 'Serology', 'sample_type' => 'Serum', 'price' => 400, 'params' => [$t('HBsAg', 'Negative', $posneg)]],
            ['code' => 'HCV', 'name' => 'Anti-HCV (Hepatitis C)', 'category' => 'Serology', 'sample_type' => 'Serum', 'price' => 400, 'params' => [$t('Anti-HCV', 'Negative', $posneg)]],
            ['code' => 'HIV', 'name' => 'Anti-HIV I & II', 'category' => 'Serology', 'sample_type' => 'Serum', 'price' => 600, 'params' => [$t('Anti-HIV', 'Non-reactive', 'Non-reactive,Reactive')]],
            ['code' => 'WIDAL', 'name' => 'Widal Test', 'category' => 'Serology', 'sample_type' => 'Serum', 'price' => 350, 'params' => [
                $t('Salmonella Typhi O', '< 1:80', '< 1:80,1:80,1:160,1:320'), $t('Salmonella Typhi H', '< 1:80', '< 1:80,1:80,1:160,1:320'),
            ]],
            ['code' => 'TYPHI', 'name' => 'Typhidot (IgM / IgG)', 'category' => 'Serology', 'sample_type' => 'Serum', 'price' => 800, 'params' => [$t('IgM', 'Negative', $posneg), $t('IgG', 'Negative', $posneg)]],
            ['code' => 'MP', 'name' => 'Malaria Parasite (MP)', 'category' => 'Serology', 'sample_type' => 'Blood (EDTA)', 'price' => 300, 'params' => [$t('Malaria Parasite', 'Not seen', 'Not seen,P. vivax seen,P. falciparum seen')]],
            ['code' => 'DENGUE', 'name' => 'Dengue NS1 Antigen', 'category' => 'Serology', 'sample_type' => 'Serum', 'price' => 1500, 'params' => [$t('NS1 Antigen', 'Negative', $posneg)]],
            ['code' => 'PREG', 'name' => 'Pregnancy Test (Urine β-hCG)', 'category' => 'Serology', 'sample_type' => 'Urine', 'price' => 250, 'params' => [$t('β-hCG', 'Negative', $posneg)]],

            // Urine / stool
            ['code' => 'URE', 'name' => 'Urine Routine Examination', 'category' => 'Clinical Pathology', 'sample_type' => 'Urine', 'price' => 300, 'params' => [
                $t('Colour', 'Pale yellow'), $t('Appearance', 'Clear', 'Clear,Turbid'), $n('pH', null, 4.5, 8), $n('Specific Gravity', null, 1.005, 1.03),
                $t('Protein', 'Nil', 'Nil,Trace,+,++,+++'), $t('Glucose', 'Nil', 'Nil,Trace,+,++,+++'),
                $t('Pus cells', '0 - 5 /HPF'), $t('Red cells', '0 - 2 /HPF'), $t('Epithelial cells', 'Few'), $t('Crystals', 'Nil'), $t('Bacteria', 'Nil'),
            ]],
            ['code' => 'SRE', 'name' => 'Stool Routine Examination', 'category' => 'Clinical Pathology', 'sample_type' => 'Stool', 'price' => 300, 'params' => [
                $t('Consistency', 'Formed'), $t('Mucus', 'Nil'), $t('Blood', 'Nil'), $t('Pus cells', 'Nil'), $t('Ova / Cysts', 'Not seen'),
            ]],
        ];
    }
}
