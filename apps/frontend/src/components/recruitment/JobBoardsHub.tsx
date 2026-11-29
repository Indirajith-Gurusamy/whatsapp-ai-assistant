'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ArrowUpRight, CheckCircle2, Copy, Loader2, Settings, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    buildBoardSearchUrl,
    careersApi,
    jobBoardApi,
    LINKEDIN_FEED_ENDPOINT,
    CAREERS_APPLY_WEBHOOK_ENDPOINT,
    type CareersSettings,
    type JobBoardConnector,
    type JobItem,
    type JobPosting,
} from '@/lib/recruitment';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

interface JobBoardsHubProps {
    job: JobItem;
    postings: JobPosting[];
    postingsLoading: boolean;
    postingBusy: string | null;
    onPostAll: () => void;
    onUnpost: (connectorId: string) => void;
    onReload: () => void;
}

function statusPill(status: string): string {
    switch (status) {
        case 'SYNCED':
            return 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300';
        case 'FAILED':
            return 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300';
        case 'EXPIRED':
        case 'REMOVED':
        case 'DISABLED':
            return 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400';
        default:
            return 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300';
    }
}

export function JobBoardsHub({
    job,
    postings,
    postingsLoading,
    postingBusy,
    onPostAll,
    onUnpost,
    onReload,
}: JobBoardsHubProps) {
    const [connectors, setConnectors] = useState<JobBoardConnector[]>([]);
    const [settings, setSettings] = useState<CareersSettings | null>(null);

    const refreshConnectors = useCallback(async () => {
        try {
            setConnectors(await jobBoardApi.listConnectors());
        } catch {
            /* non-fatal — fall back to postings only */
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        jobBoardApi
            .listConnectors()
            .then((cs) => {
                if (!cancelled) setConnectors(cs);
            })
            .catch(() => null);
        careersApi
            .settings()
            .then((s) => {
                if (!cancelled) setSettings(s);
            })
            .catch(() => null);
        return () => {
            cancelled = true;
        };
    }, []);

    const company = settings?.company_name || job.organization_name || 'Company';
    const connectorFor = (provider: string) => connectors.find((c) => c.provider === provider);
    const postingFor = (connectorId: string | undefined) =>
        connectorId ? postings.find((p) => p.connector_id === connectorId) : undefined;

    const linkedinConnector = connectorFor('linkedin');
    const linkedinPosting = postingFor(linkedinConnector?.id);
    const joobleConnector = connectorFor('jooble');
    const jooblePosting = postingFor(joobleConnector?.id);
    const otherConnectors = connectors.filter((c) => c.provider !== 'linkedin' && c.provider !== 'jooble');

    const publishedCount =
        2 +
        (linkedinPosting?.status === 'SYNCED' ? 1 : 0) +
        (jooblePosting?.status === 'SYNCED' ? 1 : 0);

    const toggleEnabled = async (c: JobBoardConnector, enabled: boolean) => {
        try {
            await jobBoardApi.updateConnector(c.id, { enabled });
            await refreshConnectors();
            onReload();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to update');
        }
    };

    const copyText = async (text: string, label: string) => {
        try {
            await navigator.clipboard.writeText(text);
            toast.success(`${label} copied`);
        } catch {
            toast.error(`Could not copy ${label}`);
        }
    };

    const connectorRow = (label: string, connector?: JobBoardConnector, posting?: JobPosting, extra?: React.ReactNode) => {
        const enabled = connector?.enabled ?? false;
        return (
            <li className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <p className="text-sm font-medium">{connector?.name || label}</p>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusPill(posting?.status ?? (enabled ? 'PENDING' : 'DISABLED'))}`}>
                            {posting?.status ?? (enabled ? 'Pending post' : 'Not posted')}
                        </span>
                    </div>
                    {posting?.error_message ? (
                        <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">{posting.error_message}</p>
                    ) : (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {posting?.source_label ? `source: ${posting.source_label}` : 'Enable the connector to post this job.'}
                        </p>
                    )}
                    {extra}
                </div>
                <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={enabled}
                            disabled={!connector}
                            onChange={(e) => connector && toggleEnabled(connector, e.target.checked)}
                            className="h-4 w-4 rounded border-gray-300 accent-orange-600"
                        />
                        Enabled
                    </label>
                    {posting?.external_url && (
                        <a
                            href={posting.external_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-orange-600 hover:text-orange-700"
                        >
                            View <ArrowUpRight className="h-3 w-3" />
                        </a>
                    )}
                    {posting?.status === 'SYNCED' && (
                        <Button variant="outline" size="sm" onClick={() => onUnpost(posting.connector_id)} disabled={postingBusy !== null}>
                            {postingBusy === posting.connector_id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                            Unpost
                        </Button>
                    )}
                </div>
            </li>
        );
    };

    return (
        <div className="rounded-lg border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="text-sm font-semibold">Free Job Posting</h3>
                    <p className="text-xs text-muted-foreground">
                        Published channels (<span className="font-medium">{publishedCount} live</span>) — automatic from your careers
                        page, no per-job work.
                    </p>
                </div>
                <Button variant="outline" size="sm" onClick={onPostAll} disabled={postingBusy !== null}>
                    {postingBusy === 'all' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Post to all
                </Button>
            </div>

            {postingsLoading && (
                <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading postings…
                </div>
            )}

            {!postingsLoading && (
                <ul className="divide-y">
                    <li className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                                <p className="text-sm font-medium">Google for Jobs</p>
                                <span className="rounded-full px-2 py-0.5 text-[11px] font-medium bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300">
                                    Active
                                </span>
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                Google indexes your jobs automatically via structured data (JSON-LD) + the jobs sitemap.
                            </p>
                        </div>
                        <a
                            href={buildBoardSearchUrl('google', job, company)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-orange-600 hover:text-orange-700"
                        >
                            Find my job on Google <ArrowUpRight className="h-3 w-3" />
                        </a>
                    </li>
                    <li className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                                <p className="text-sm font-medium">Indeed</p>
                                <span className="rounded-full px-2 py-0.5 text-[11px] font-medium bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300">
                                    Active
                                </span>
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                Indeed crawls your careers feed — this posting goes live on Indeed within 24–48 hours.
                            </p>
                        </div>
                        <a
                            href={buildBoardSearchUrl('indeed', job, company)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-orange-600 hover:text-orange-700"
                        >
                            Find my job on Indeed <ArrowUpRight className="h-3 w-3" />
                        </a>
                    </li>
                    {connectorRow(
                        'LinkedIn',
                        linkedinConnector,
                        linkedinPosting,
                        linkedinConnector ? (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                {linkedinConnector.config && (linkedinConnector.config as Record<string, unknown>).linkedin_company_page ? (
                                    <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground break-all">
                                        page: {String((linkedinConnector.config as Record<string, unknown>).linkedin_company_page)}
                                    </span>
                                ) : (
                                    <Link href="/settings?tab=recruitment" className="text-[11px] font-medium text-orange-600 hover:text-orange-700">
                                        Add your LinkedIn company page →
                                    </Link>
                                )}
                                <button
                                    type="button"
                                    onClick={() => copyText(`${API_BASE_URL}${LINKEDIN_FEED_ENDPOINT}`, 'LinkedIn feed URL')}
                                    className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-orange-600"
                                >
                                    <Copy className="h-3 w-3" /> copy LinkedIn feed URL
                                </button>
                            </div>
                        ) : (
                            <Link href="/settings?tab=recruitment" className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-orange-600 hover:text-orange-700">
                                Connect LinkedIn in Settings →
                            </Link>
                        )
                    )}
                    {connectorRow('Jooble', joobleConnector, jooblePosting, (
                        <a
                            href={buildBoardSearchUrl('jooble', job, company)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-orange-600 hover:text-orange-700"
                        >
                            Find my job on Jooble <ArrowUpRight className="h-3 w-3" />
                        </a>
                    ))}
                </ul>
            )}

            {otherConnectors.length > 0 && (
                <div className="mt-4">
                    <p className="mb-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Other boards &amp; feeds</p>
                    <ul className="divide-y">
                        {otherConnectors.map((c) =>
                            connectorRow(c.name, c, postingFor(c.id))
                        )}
                    </ul>
                </div>
            )}

            {job.is_published === false && (
                <p className="mt-3 text-xs text-muted-foreground">
                    Publish this job first — job boards only accept published jobs.
                </p>
            )}

            <div className="mt-4 rounded-lg border bg-muted/40 p-3">
                <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Settings className="h-3.5 w-3.5" /> Job Boards Connect — inbound applications
                </p>
                <p className="text-xs text-muted-foreground">
                    Boards send applications back automatically and candidates are tagged with the board&apos;s source label
                    (e.g. “Applied via LinkedIn”). Empty or duplicate submissions are skipped.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                    {[CAREERS_APPLY_WEBHOOK_ENDPOINT, '/api/careers/linkedin/applications'].map((ep) => (
                        <button
                            key={ep}
                            type="button"
                            onClick={() => copyText(`${API_BASE_URL}${ep}`, 'webhook URL')}
                            className="inline-flex items-center gap-1 rounded-md bg-background px-2 py-1 text-[11px] font-mono text-muted-foreground hover:text-orange-600"
                        >
                            <Copy className="h-3 w-3" /> {ep}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}