// Schema.org JobPosting JSON-LD for public job detail pages (Google for Jobs,
// Bing, Indeed/ZipRecruiter crawlers). Values mirror what's visible on the page
// (content-schema parity).

import type { CareersJob, CareersSettings } from "@/lib/recruitment";

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function descriptionToHtml(description: string | null): string {
    const text = (description ?? "").trim();
    if (!text) return "";
    const blocks = escapeHtml(text)
        .split(/\n{2,}/)
        .map((b) => b.replace(/\n/g, "<br/>"))
        .filter(Boolean);
    return blocks.map((b) => `<p>${b}</p>`).join("");
}

function employmentType(contractType: string | null): string {
    const v = (contractType ?? "").trim().toLowerCase();
    if (v.includes("full")) return "FULL_TIME";
    if (v.includes("part")) return "PART_TIME";
    if (v.includes("intern")) return "INTERN";
    if (v.includes("contract") || v.includes("free")) return "CONTRACTOR";
    return "OTHER";
}

function salaryUnit(frequency: string | null): string | undefined {
    const v = (frequency ?? "").trim().toLowerCase();
    if (v.includes("hour")) return "HOUR";
    if (v.includes("day")) return "DAY";
    if (v.includes("week")) return "WEEK";
    if (v.includes("year")) return "YEAR";
    if (v.includes("month")) return "MONTH";
    return undefined;
}

function absoluteCareersUrl(settings: CareersSettings, origin: string): string {
    if (/^https?:\/\//i.test(settings.careers_url)) return settings.careers_url;
    return `${origin}${settings.careers_url}`;
}

export function buildJobPostingLdJson(
    job: CareersJob,
    settings: CareersSettings,
    origin: string
): Record<string, unknown> {
    const companyName = settings.company_name || job.organization_name || "Company";
    const jobUrl = `${origin}/careers/jobs/${encodeURIComponent(job.slug)}`;

    const location = job.location?.trim();
    const hasPhysicalLocation = !!location && !/^remote$/i.test(location);

    const ld: Record<string, unknown> = {
        "@context": "https://schema.org/",
        "@type": "JobPosting",
        title: job.title,
        description: descriptionToHtml(job.description),
        identifier: {
            "@type": "PropertyValue",
            name: companyName,
            value: job.id,
        },
        datePosted: job.created_at,
        directApply: true,
        url: jobUrl,
        employmentType: employmentType(job.contract_type),
        hiringOrganization: {
            "@type": "Organization",
            name: companyName,
            sameAs: absoluteCareersUrl(settings, origin),
        },
    };

    const orgLogo = settings.company_logo_url?.trim();
    if (orgLogo) {
        (ld.hiringOrganization as Record<string, string>).logo = orgLogo;
    }

    if (hasPhysicalLocation) {
        ld.jobLocation = {
            "@type": "Place",
            address: {
                "@type": "PostalAddress",
                addressLocality: location,
            },
        };
    }

    if (job.is_remote) {
        ld.jobLocationType = "TELECOMMUTE";
    }

    if (job.salary_min != null || job.salary_max != null) {
        const unitText = salaryUnit(job.salary_frequency) ?? "MONTH";
        const value: Record<string, unknown> = { "@type": "QuantitativeValue", unitText };
        if (job.salary_min != null && job.salary_max != null) {
            value.minValue = job.salary_min;
            value.maxValue = job.salary_max;
        } else {
            value.value = job.salary_min ?? job.salary_max;
        }
        ld.baseSalary = {
            "@type": "MonetaryAmount",
            currency: job.salary_currency || "USD",
            value,
        };
    }

    return ld;
}