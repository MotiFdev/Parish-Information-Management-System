<?php

namespace App\Services;

use App\Models\Household;
use App\Models\Parishioner;

/**
 * Keeps a household's head and its members' "Head" relationship in step,
 * whichever side was edited: the household form or a parishioner's record.
 * A household has at most one head, and the head is always a member.
 */
class Households
{
    /**
     * Makes $head the household's head (or leaves it without one), moving them into the household.
     */
    public function setHead(Household $household, ?Parishioner $head): void
    {
        $previous = $household->head_parishioner_id;
        if ($previous && $previous !== $head?->parishioner_id) {
            Parishioner::query()->whereKey($previous)
                ->where('household_id', $household->household_id)->where('relationship_to_head', 'Head')
                ->update(['relationship_to_head' => null]);
        }

        if ($head) {
            if ($head->household_id && $head->household_id !== $household->household_id) {
                Household::query()->whereKey($head->household_id)
                    ->where('head_parishioner_id', $head->parishioner_id)->update(['head_parishioner_id' => null]);
            }
            $head->forceFill(['household_id' => $household->household_id, 'relationship_to_head' => 'Head'])->save();
        }

        $household->forceFill(['head_parishioner_id' => $head?->parishioner_id])->save();
    }

    /**
     * After a parishioner's household or relationship changed: a new "Head" takes over the
     * household, and a head who left or became something else leaves it without one.
     */
    public function memberChanged(Parishioner $member, ?int $previousHouseholdId): void
    {
        if ($previousHouseholdId) {
            $stillHead = $member->household_id === $previousHouseholdId && $member->relationship_to_head === 'Head';
            if (! $stillHead) {
                Household::query()->whereKey($previousHouseholdId)
                    ->where('head_parishioner_id', $member->parishioner_id)->update(['head_parishioner_id' => null]);
            }
        }

        if ($member->household_id && $member->relationship_to_head === 'Head') {
            $this->setHead(Household::query()->findOrFail($member->household_id), $member);
        }
    }
}
