<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class LabResult extends Model
{
    protected $fillable = [
        'lab_order_item_id', 'lab_test_parameter_id', 'parameter_name', 'unit', 'normal_range', 'value', 'flag', 'sort_order',
    ];
}
