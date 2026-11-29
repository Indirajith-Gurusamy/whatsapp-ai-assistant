"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Copy, Loader2, Plus, TestTube2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { FloatingInput } from "@/components/ui/floating-input";
import {
    JOB_BOARD_PROVIDERS,
    jobBoardApi,
    FEED_XML_ENDPOINT,
    FEED_JSON_ENDPOINT,
    LINKEDIN_FEED_ENDPOINT,
    type JobBoardConnector,
    type JobBoardProviderKey,
} from "@/lib/recruitment";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export function JobBoardsSection() {
    const [connectors, setConnectors] = useState<JobBoardConnector[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState<string | null>(null);
    const [deleting, setDeleting] = useState<string | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [editing, setEditing] = useState<JobBoardConnector | null>(null);

    const [provider, setProvider] = useState<JobBoardProviderKey>("deep_link");
    const [name, setName] = useState("");
    const [sourceLabel, setSourceLabel] = useState("");
    const [enabled, setEnabled] = useState(true);
    const [applyTemplate, setApplyTemplate] = useState("");
    const [apiKey, setApiKey] = useState("");
    const [linkedinCompanyPage, setLinkedinCompanyPage] = useState("");
    const [linkedinOrgId, setLinkedinOrgId] = useState("");
    const [linkedinClientId, setLinkedinClientId] = useState("");
    const [linkedinClientSecret, setLinkedinClientSecret] = useState("");
    const [linkedinRedirectUri, setLinkedinRedirectUri] = useState("");

    const load = useCallback(async () => {
        try {
            setLoading(true);
            setConnectors(await jobBoardApi.listConnectors());
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Failed to load job boards");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const startCreate = () => {
        setEditing(null);
        setProvider("deep_link");
        setName("");
        setSourceLabel("");
        setEnabled(true);
        setApplyTemplate("");
        setApiKey("");
        setLinkedinCompanyPage("");
        setLinkedinOrgId("");
        setLinkedinClientId("");
        setLinkedinClientSecret("");
        setLinkedinRedirectUri("");
        setShowForm(true);
    };

    const startEdit = (c: JobBoardConnector) => {
        setEditing(c);
        setProvider(c.provider as JobBoardProviderKey);
        setName(c.name);
        setSourceLabel(c.source_label);
        setEnabled(c.enabled);
        const cfg = (c.config as Record<string, unknown> | null) ?? {};
        setApplyTemplate(String(cfg.apply_url_template ?? ""));
        setLinkedinCompanyPage(String(cfg.linkedin_company_page ?? ""));
        setLinkedinOrgId(String(cfg.linkedin_organization_id ?? ""));
        setLinkedinClientId(String(cfg.linkedin_oauth_client_id ?? ""));
        setLinkedinRedirectUri(String(cfg.linkedin_redirect_uri ?? ""));
        setLinkedinClientSecret("");
        setApiKey("");
        setShowForm(true);
    };

    const submit = async () => {
        if (!name.trim() || !sourceLabel.trim()) {
            toast.error("Name and source label are required");
            return;
        }
        const config: Record<string, unknown> = {};
        if (applyTemplate.trim()) config.apply_url_template = applyTemplate.trim();
        if (linkedinCompanyPage.trim()) config.linkedin_company_page = linkedinCompanyPage.trim();
        if (linkedinOrgId.trim()) config.linkedin_organization_id = linkedinOrgId.trim();
        if (linkedinClientId.trim()) config.linkedin_oauth_client_id = linkedinClientId.trim();
        if (linkedinRedirectUri.trim()) config.linkedin_redirect_uri = linkedinRedirectUri.trim();
        const credentials: Record<string, unknown> = {};
        if (apiKey.trim()) credentials.api_key = apiKey.trim();
        if (linkedinClientSecret.trim()) credentials.linkedin_oauth_client_secret = linkedinClientSecret.trim();
        setSaving(true);
        try {
            if (editing) {
                const data: Record<string, unknown> = { name: name.trim(), source_label: sourceLabel.trim(), enabled, config };
                if (Object.keys(credentials).length) data.credentials = credentials;
                await jobBoardApi.updateConnector(editing.id, data);
                toast.success("Job board updated");
            } else {
                await jobBoardApi.createConnector({ provider, name: name.trim(), source_label: sourceLabel.trim(), enabled, config, credentials });
                toast.success("Job board connected");
            }
            setShowForm(false);
            setEditing(null);
            await load();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Failed to save job board");
        } finally {
            setSaving(false);
        }
    };

    const toggleEnabled = async (c: JobBoardConnector) => {
        try {
            await jobBoardApi.updateConnector(c.id, { enabled: !c.enabled });
            await load();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Failed to update");
        }
    };

    const runTest = async (c: JobBoardConnector) => {
        setTesting(c.id);
        try {
            const res = await jobBoardApi.testConnector(c.id);
            if (res.ok) toast.success(res.message);
            else toast.error(res.message);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Test failed");
        } finally {
            setTesting(null);
        }
    };

    const removeConnector = async (c: JobBoardConnector) => {
        setDeleting(c.id);
        try {
            await jobBoardApi.removeConnector(c.id);
            toast.success("Job board removed (postings deleted)");
            await load();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "Failed to delete");
        } finally {
            setDeleting(null);
        }
    };

    const copyFeed = async () => {
        const url = `${API_BASE_URL}${FEED_XML_ENDPOINT}`;
        try {
            await navigator.clipboard.writeText(url);
            toast.success("Feed URL copied");
        } catch {
            toast.error("Could not copy feed URL");
        }
    };

    const copyLinkedInFeed = async () => {
        const url = `${API_BASE_URL}${LINKEDIN_FEED_ENDPOINT}`;
        try {
            await navigator.clipboard.writeText(url);
            toast.success("LinkedIn feed URL copied");
        } catch {
            toast.error("Could not copy LinkedIn feed URL");
        }
    };

    const providerLabel = (key: string) => {
        return JOB_BOARD_PROVIDERS.find((p) => p.value === key)?.label ?? key;
    };

    const inputCls =
        "w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40";

    if (loading) {
        return (
            <div className="flex items-center justify-center py-10 text-sm text-gray-400">
                <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading job boards…
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 sm:p-4 space-y-2 bg-gray-50/60 dark:bg-gray-800/30">
                <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Public job feed</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                    Enable the <span className="font-medium">Careers feed</span> connector to publish every open job at:
                </p>
                <div className="flex flex-wrap items-center gap-2">
                    <code className="text-xs rounded-md bg-gray-100 dark:bg-gray-800 px-2 py-1 text-gray-600 dark:text-gray-300 break-all">
                        {API_BASE_URL}{FEED_XML_ENDPOINT}
                    </code>
                    <button
                        type="button"
                        onClick={copyFeed}
                        className="inline-flex items-center gap-1 text-xs font-medium text-orange-600 hover:text-orange-700"
                    >
                        <Copy className="w-3.5 h-3.5" /> Copy
                    </button>
                </div>
                <p className="text-xs text-gray-400 dark:text-gray-500">
                    Also available as JSON at <code className="font-mono">{FEED_JSON_ENDPOINT}</code>. Submitting via a{" "}
                    <span className="font-medium">Deep link</span> or <span className="font-medium">Jooble</span> connector
                    tags applicants with the connector&apos;s source label, and job boards can POST applications to{" "}
                    <code className="font-mono">/api/careers/job-board-applications</code>.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-xs text-gray-500 dark:text-gray-400">LinkedIn (Job Wrapping):</span>
                    <code className="text-xs rounded-md bg-gray-100 dark:bg-gray-800 px-2 py-1 text-gray-600 dark:text-gray-300 break-all">
                        {API_BASE_URL}{LINKEDIN_FEED_ENDPOINT}
                    </code>
                    <button
                        type="button"
                        onClick={copyLinkedInFeed}
                        className="inline-flex items-center gap-1 text-xs font-medium text-orange-600 hover:text-orange-700"
                    >
                        <Copy className="w-3.5 h-3.5" /> Copy
                    </button>
                    <span className="text-xs text-gray-400 dark:text-gray-500">
                        Paste into LinkedIn Recruiter → Job posting → Add job source → LinkedIn Jobs XML.
                    </span>
                </div>
            </div>

            <div className="space-y-3">
                {connectors.length === 0 && !showForm && (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                        No connectors yet. Add one to start publishing jobs to external job boards.
                    </p>
                )}

                {connectors.map((c) => (
                    <div
                        key={c.id}
                        className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 sm:p-4 space-y-2"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                                <p className="text-sm font-medium text-gray-800 dark:text-gray-200 flex items-center gap-2 flex-wrap">
                                    {c.name}
                                    {!c.enabled && (
                                        <span className="text-[10px] font-semibold uppercase tracking-wide bg-gray-100 dark:bg-gray-800 text-gray-500 rounded px-1.5 py-0.5">
                                            Disabled
                                        </span>
                                    )}
                                </p>
                                <p className="text-xs text-gray-500 dark:text-gray-400">
                                    {providerLabel(c.provider)} · source label{" "}
                                    <span className="font-mono">{c.source_label}</span>
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={c.enabled}
                                        onChange={() => toggleEnabled(c)}
                                        className="h-4 w-4 rounded border-gray-300 accent-orange-600"
                                    />
                                    Enabled
                                </label>
                                <button
                                    type="button"
                                    onClick={() => runTest(c)}
                                    disabled={testing === c.id}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 hover:text-orange-600 dark:text-gray-300 transition-colors"
                                    title="Test connector"
                                >
                                    {testing === c.id ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <TestTube2 className="w-3.5 h-3.5" />
                                    )}
                                    Test
                                </button>
                                {c.provider === "linkedin" && (
                                    <a
                                        href={`${API_BASE_URL}/api/v1/job-boards/linkedin/connect?connector_id=${c.id}`}
                                        className="text-xs font-medium text-orange-600 hover:text-orange-700 transition-colors"
                                        title="Connect LinkedIn company via OAuth"
                                    >
                                        Connect
                                    </a>
                                )}
                                <button
                                    type="button"
                                    onClick={() => startEdit(c)}
                                    className="text-xs font-medium text-gray-600 hover:text-orange-600 dark:text-gray-300 transition-colors"
                                >
                                    Edit
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (window.confirm(`Remove "${c.name}"? Its posting links will be deleted.`)) {
                                            removeConnector(c);
                                        }
                                    }}
                                    disabled={deleting === c.id}
                                    className="text-xs font-medium text-red-500 hover:text-red-700 transition-colors"
                                    title="Delete"
                                >
                                    {deleting === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                                </button>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2 text-[11px]">
                            {c.config && (c.config as Record<string, unknown>).apply_url_template ? (
                                <span className="rounded bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 text-gray-500 dark:text-gray-400 font-mono">
                                    {String((c.config as Record<string, unknown>).apply_url_template)}
                                </span>
                            ) : null}
                            {c.credentials_masked && Object.keys(c.credentials_masked).length > 0 && (
                                <span className="rounded bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 text-gray-500 dark:text-gray-400">
                                    {Object.keys(c.credentials_masked).map((k) => `${k} ••••••••`).join(", ")}
                                </span>
                            )}
                        </div>
                    </div>
                ))}
            </div>

            {showForm && (
                <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 sm:p-4 space-y-3 bg-gray-50/60 dark:bg-gray-800/30">
                    <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                        {editing ? `Edit ${editing.name}` : "Add a job board"}
                    </p>
                    <div className="space-y-2">
                        <label className="block text-xs font-medium text-gray-500 dark:text-gray-400" htmlFor="jb_provider">
                            Provider
                        </label>
                        <select
                            id="jb_provider"
                            value={provider}
                            onChange={(e) => setProvider(e.target.value as JobBoardProviderKey)}
                            disabled={!!editing}
                            className={inputCls}
                        >
                            {JOB_BOARD_PROVIDERS.map((p) => (
                                <option key={p.value} value={p.value}>
                                    {p.label}
                                </option>
                            ))}
                        </select>
                        <p className="text-xs text-gray-400 dark:text-gray-500">
                            {JOB_BOARD_PROVIDERS.find((p) => p.value === provider)?.hint}
                        </p>
                    </div>

                    <FloatingInput
                        label="Connector name"
                        id="jb_name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                    <FloatingInput
                        label="Source label"
                        id="jb_source_label"
                        value={sourceLabel}
                        onChange={(e) => setSourceLabel(e.target.value)}
                    />
                    <p className="text-xs text-gray-400 dark:text-gray-500 -mt-2">
                        Source label tags applicants (shown in the candidate source filter), e.g. “Jooble”.
                    </p>

                    {provider !== "jooble" && provider !== "feed" && (
                        <FloatingInput
                            label="Apply URL template"
                            id="jb_apply_template"
                            value={applyTemplate}
                            onChange={(e) => setApplyTemplate(e.target.value)}
                        />
                    )}
                    {provider === "feed" && (
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                            Applications on your careers page are tagged with this connector&apos;s source label.
                        </p>
                    )}
                    {(provider === "jooble" || provider === "indeed") && (
                        <FloatingInput
                            label={provider === "jooble" ? "API key (optional)" : "API key"}
                            id="jb_api_key"
                            type="password"
                            value={apiKey}
                            onChange={(e) => setApiKey(e.target.value)}
                        />
                    )}

                    {provider === "linkedin" && (
                        <div className="space-y-2 rounded-lg border border-gray-200 dark:border-gray-700 p-3">
                            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                                LinkedIn automatic posting
                            </p>
                            <p className="text-xs text-gray-400 dark:text-gray-500">
                                Two automatic paths: set this up via <span className="font-medium">LinkedIn Jobs XML feed</span>{" "}
                                (waiting on your LinkedIn Recruiter / Job Slots contract), and/or the{" "}
                                <span className="font-medium">Simple Job Posting API</span> (activates once LinkedIn grants this
                                app Apply Connect partner access).
                            </p>
                            <FloatingInput
                                label="Company page URL"
                                id="jb_li_page"
                                value={linkedinCompanyPage}
                                onChange={(e) => setLinkedinCompanyPage(e.target.value)}
                            />
                            <FloatingInput
                                label="Organization ID (from your LinkedIn page ID)"
                                id="jb_li_org"
                                value={linkedinOrgId}
                                onChange={(e) => setLinkedinOrgId(e.target.value)}
                            />
                            <FloatingInput
                                label="OAuth app Client ID (LinkedIn developer app)"
                                id="jb_li_client_id"
                                value={linkedinClientId}
                                onChange={(e) => setLinkedinClientId(e.target.value)}
                            />
                            <FloatingInput
                                label="OAuth app Client Secret"
                                id="jb_li_client_secret"
                                type="password"
                                value={linkedinClientSecret}
                                onChange={(e) => setLinkedinClientSecret(e.target.value)}
                            />
                            <FloatingInput
                                label="OAuth redirect URI (optional — leave empty for automatic)"
                                id="jb_li_redirect"
                                value={linkedinRedirectUri}
                                onChange={(e) => setLinkedinRedirectUri(e.target.value)}
                            />
                            {editing && (
                                <a
                                    href={`${API_BASE_URL}/api/v1/job-boards/linkedin/connect?connector_id=${editing.id}`}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-orange-600 hover:text-orange-700"
                                >
                                    Connect with LinkedIn (OAuth) →
                                </a>
                            )}
                        </div>
                    )}

                    <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(e) => setEnabled(e.target.checked)}
                            className="h-4 w-4 rounded border-gray-300 accent-orange-600"
                        />
                        Enabled
                    </label>

                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                        <button
                            type="button"
                            onClick={() => {
                                setShowForm(false);
                                setEditing(null);
                            }}
                            disabled={saving}
                            className="px-3 py-2 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={submit}
                            disabled={saving}
                            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-orange-600 hover:bg-orange-700 text-white transition-colors disabled:opacity-60"
                        >
                            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                            {editing ? "Save changes" : "Connect"}
                        </button>
                    </div>
                </div>
            )}

            {!showForm && (
                <button
                    type="button"
                    onClick={startCreate}
                    className="inline-flex items-center gap-2 w-full border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg py-2.5 text-sm text-gray-500 hover:border-orange-400 hover:text-orange-600 transition-colors"
                >
                    <Plus className="w-4 h-4" /> Add job board connector
                </button>
            )}
        </div>
    );
}