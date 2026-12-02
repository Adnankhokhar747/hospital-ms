<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A lead from the public website (platform level, not tenant scoped). */
class Inquiry extends Model
{
    public const STATUSES = ['new' => 'New', 'contacted' => 'Contacted', 'demo' => 'Demo given', 'converted' => 'Customer', 'closed' => 'Closed'];

    protected $fillable = ['name', 'hospital_name', 'city', 'phone', 'email', 'size', 'deployment', 'modules', 'message',
        'status', 'notes', 'hospital_id', 'ip', 'user_agent'];

    protected $hidden = ['user_agent'];

    protected function casts(): array
    {
        return ['modules' => 'array'];
    }

    public function hospital(): BelongsTo
    {
        return $this->belongsTo(Hospital::class);
    }
}
