"use client";

import React from "react";
import { toast } from "sonner";
import { useSettings } from "@/hooks/useSettings";
import { FloatingInput } from "@/components/ui/floating-input";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingsSaveFooter } from "@/components/settings/SettingsSaveFooter";
import { settingsFormWrap } from "@/components/settings/settings-layout";

export function LoanTab({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) {
    const {
        settings,
        isLoading,
        isSaving,
        hasChanges,
        updateField,
        saveSettings,
    } = useSettings("loan");

    React.useEffect(() => {
        onDirtyChange?.(hasChanges);
    }, [hasChanges, onDirtyChange]);

    if (isLoading) {
        return (
            <div className="space-y-6">
                {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-[52px] w-full rounded-lg" />
                ))}
            </div>
        );
    }

    const save = async () => {
        const min = Number(settings.min_daily_calls ?? 24);
        const max = Number(settings.max_daily_calls ?? 36);
        const fallback = Number(settings.default_daily_calls ?? 24);
        if (!Number.isInteger(min) || !Number.isInteger(max) || !Number.isInteger(fallback)) {
            toast.error("Call limits must be whole numbers");
            return;
        }
        if (min < 1 || max > 500 || min > max) {
            toast.error("Minimum must be at least 1, maximum at most 500, and minimum cannot exceed maximum");
            return;
        }
        if (fallback < min || fallback > max) {
            toast.error(`Default daily calls must be between ${min} and ${max}`);
            return;
        }
        await saveSettings();
    };

    return (
        <form autoComplete="off" onSubmit={(event) => event.preventDefault()}>
            <div className={settingsFormWrap}>
                <FloatingInput
                    label="Minimum Daily Calls *"
                    id="loan_min_daily_calls_nofill"
                    name="loan_min_daily_calls_nofill"
                    autoComplete="off"
                    type="number"
                    min={1}
                    max={500}
                    value={settings.min_daily_calls || "24"}
                    onChange={(event) => updateField("min_daily_calls", event.target.value)}
                />
                <FloatingInput
                    label="Maximum Daily Calls *"
                    id="loan_max_daily_calls_nofill"
                    name="loan_max_daily_calls_nofill"
                    autoComplete="off"
                    type="number"
                    min={1}
                    max={500}
                    value={settings.max_daily_calls || "36"}
                    onChange={(event) => updateField("max_daily_calls", event.target.value)}
                />
                <FloatingInput
                    label="Default Daily Call Target *"
                    id="loan_default_daily_calls_nofill"
                    name="loan_default_daily_calls_nofill"
                    autoComplete="off"
                    type="number"
                    min={1}
                    max={500}
                    value={settings.default_daily_calls || "24"}
                    onChange={(event) => updateField("default_daily_calls", event.target.value)}
                />
                <p className="text-xs text-muted-foreground -mt-2">
                    Used when creating employees and auto-allocating clients. Auto-allocation always
                    stays within the minimum and maximum.
                </p>
            </div>

            <SettingsSaveFooter
                onSave={save}
                isSaving={isSaving}
                hasChanges={hasChanges}
            />
        </form>
    );
}
