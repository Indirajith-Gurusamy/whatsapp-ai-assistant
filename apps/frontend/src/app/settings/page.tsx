"use client";

import React, { useState, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { MessageSquare, Brain, Zap, Users, ClipboardList, ShieldAlert, Mail, Briefcase, PhoneCall } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { WhatsAppTab } from "@/components/settings/WhatsAppTab";
import { EmailTab } from "@/components/settings/EmailTab";
import { AITab } from "@/components/settings/AITab";
import { AutomationTab } from "@/components/settings/AutomationTab";
import { CRMTab } from "@/components/settings/CRMTab";
import { RecruitmentTab } from "@/components/settings/RecruitmentTab";
import { LoanTab } from "@/components/settings/LoanTab";
import { AuditLogPanel } from "@/components/settings/AuditLogPanel";
import { Skeleton } from "@/components/ui/skeleton";

import { UnsavedChangesModal } from "@/components/ui/unsaved-changes-modal";
import { settingsContentPad, settingsPadX } from "@/components/settings/settings-layout";

const VALID_SETTINGS_TABS = new Set(["whatsapp", "email", "ai", "automation", "crm", "recruitment", "loan", "audit"]);

export default function SettingsPage() {
    const { isAdmin, isAdminOrHR, isLoading: authLoading } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const tabParam = searchParams.get("tab");
    const tabFromUrl = () => {
        if (tabParam && VALID_SETTINGS_TABS.has(tabParam)) return tabParam;
        return isAdmin() ? "whatsapp" : "recruitment";
    };

    const [activeTab, setActiveTab] = useState(tabFromUrl);
    const [pendingTab, setPendingTab] = useState<string | null>(null);
    const [isDirty, setIsDirty] = useState(false);

    const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);

    // Sync tab when URL changes (e.g. Vivafy navigate to /settings?tab=email)
    useEffect(() => {
        const next = tabFromUrl();
        setActiveTab((prev) => (prev === next ? prev : next));
    }, [pathname, tabParam]);

    // After auth is known, land on the correct default tab for the role
    useEffect(() => {
        if (authLoading) return;
        const fromUrl = tabParam && VALID_SETTINGS_TABS.has(tabParam) ? tabParam : null;
        if (fromUrl) return;
        const def = isAdmin() ? "whatsapp" : "recruitment";
        setActiveTab((prev) => (prev === def ? prev : def));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authLoading]);

    const pageWrap = "w-full min-w-0";
    const cardWrap =
        "w-full bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800";
    const stickyTabsClass =
        `sticky top-0 z-30 w-full ${settingsPadX} py-3 rounded-t-xl ` +
        "bg-white/95 dark:bg-gray-900/95 backdrop-blur-md supports-[backdrop-filter]:bg-white/90 " +
        "border-b border-gray-200/80 dark:border-gray-800";

    // Admin guard
    if (authLoading) {
        return (
            <div className={pageWrap}>
                <div className={`${cardWrap} ${settingsContentPad} space-y-4`}>
                    <Skeleton className="h-10 w-full" />
                    {Array.from({ length: 5 }).map((_, i) => (
                        <Skeleton key={i} className="h-14 w-full" />
                    ))}
                </div>
            </div>
        );
    }

    if (!isAdminOrHR()) {
        return (
            <div className={pageWrap}>
                <div className={`${cardWrap} text-center py-16`}>
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-red-100 mb-4">
                        <ShieldAlert className="w-8 h-8 text-red-500" />
                    </div>
                    <h2 className="text-xl font-bold text-gray-800 mb-2">Access Denied</h2>
                    <p className="text-gray-500 mb-6">Only administrators can access system settings.</p>
                    <button
                        onClick={() => router.push("/dashboard")}
                        className="px-5 py-2.5 bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium rounded-lg transition-colors"
                    >
                        Go to Dashboard
                    </button>
                </div>
            </div>
        );
    }

    const syncTabUrl = (value: string) => {
        router.replace(`/settings?tab=${value}`, { scroll: false });
    };

    const handleTabChange = (value: string) => {
        if (isDirty) {
            setPendingTab(value);
            setShowUnsavedConfirm(true);
        } else {
            setActiveTab(value);
            syncTabUrl(value);
        }
    };

    const confirmTabChange = () => {
        if (pendingTab) {
            setActiveTab(pendingTab);
            syncTabUrl(pendingTab);
            setIsDirty(false);
            setPendingTab(null);
        }
        setShowUnsavedConfirm(false);
    };

    const allTabItems = [
        { value: "whatsapp", label: "WhatsApp", shortLabel: "WA", icon: MessageSquare },
        { value: "email", label: "Email", shortLabel: "Email", icon: Mail },
        { value: "ai", label: "AI", shortLabel: "AI", icon: Brain },
        { value: "automation", label: "Automation", shortLabel: "Auto", icon: Zap },
        { value: "crm", label: "CRM", shortLabel: "CRM", icon: Users },
        { value: "recruitment", label: "Recruitment", shortLabel: "Rec", icon: Briefcase },
        { value: "loan", label: "Loan", shortLabel: "Loan", icon: PhoneCall },
        { value: "audit", label: "Audit Log", shortLabel: "Log", icon: ClipboardList },
    ];

    // HR sees only the Recruitment tab
    const tabItems = isAdmin()
        ? allTabItems
        : allTabItems.filter((tab) => tab.value === "recruitment");

    return (
        <div className={pageWrap}>
            <div className={cardWrap}>
                <Tabs value={activeTab} onValueChange={handleTabChange} className="gap-0">
                    <div className={stickyTabsClass}>
                        <TabsList className="flex w-full h-11 sm:h-10 rounded-lg bg-muted p-1 gap-0.5 sm:gap-1 shadow-none">
                            {tabItems.map((tab) => {
                                const Icon = tab.icon;
                                return (
                                    <TabsTrigger
                                        key={tab.value}
                                        value={tab.value}
                                        className="flex-1 min-w-0 h-full flex-col gap-0.5 sm:flex-row sm:gap-1.5 rounded-md border-0 px-1 py-1.5 sm:px-2 text-xs sm:text-sm font-medium
                                            text-gray-600 dark:text-gray-400
                                            data-[state=active]:bg-white data-[state=active]:text-gray-900
                                            dark:data-[state=active]:bg-white dark:data-[state=active]:text-gray-900
                                            data-[state=active]:shadow-sm data-[state=inactive]:bg-transparent"
                                    >
                                        <Icon className="w-4 h-4 shrink-0" />
                                        <span className="sm:hidden leading-none">{tab.shortLabel}</span>
                                        <span className="hidden sm:inline truncate">{tab.label}</span>
                                    </TabsTrigger>
                                );
                            })}
                        </TabsList>
                    </div>

                    <div className={settingsContentPad}>
                        <TabsContent value="whatsapp" className="mt-0">
                            <WhatsAppTab onDirtyChange={setIsDirty} />
                        </TabsContent>
                        <TabsContent value="email" className="mt-0">
                            <EmailTab onDirtyChange={setIsDirty} />
                        </TabsContent>
                        <TabsContent value="ai" className="mt-0">
                            <AITab onDirtyChange={setIsDirty} />
                        </TabsContent>
                        <TabsContent value="automation" className="mt-0">
                            <AutomationTab onDirtyChange={setIsDirty} />
                        </TabsContent>
                        <TabsContent value="crm" className="mt-0">
                            <CRMTab onDirtyChange={setIsDirty} />
                        </TabsContent>
                        <TabsContent value="recruitment" className="mt-0">
                            <RecruitmentTab onDirtyChange={setIsDirty} />
                        </TabsContent>
                        <TabsContent value="loan" className="mt-0">
                            <LoanTab onDirtyChange={setIsDirty} />
                        </TabsContent>
                        <TabsContent value="audit" className="mt-0">
                            <AuditLogPanel />
                        </TabsContent>
                    </div>
                </Tabs>
            </div>

            <UnsavedChangesModal
                isOpen={showUnsavedConfirm}
                onClose={() => setShowUnsavedConfirm(false)}
                onConfirm={confirmTabChange}
            />
        </div>
    );
}
