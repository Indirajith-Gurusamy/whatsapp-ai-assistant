import type { MetadataRoute } from "next";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [
            {
                userAgent: "*",
                allow: "/",
                disallow: ["/admin", "/settings", "/login", "/_next/"],
            },
        ],
        sitemap: `${API_BASE_URL}/api/careers/jobs-sitemap.xml`,
    };
}