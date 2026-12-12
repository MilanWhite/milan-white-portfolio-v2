import type { ImageMetadata } from "astro";
import xplode from "../assets/xplode.webp";
import cibc from "../assets/cibc.webp";
import ost from "../assets/ost.webp";
import wfc from "../assets/wfc.webp";

export const site = {
    name: "Milan White",
    headline: "Software Engineer",
    location: "Toronto, ON",
    school: { name: "University of Toronto", url: "https://www.utoronto.ca" },
    intro: "I work on backend systems, Android and machine learning. At Xplode I worked on the backend for a real-time speech translation app, and at CIBC I did Android development and security for the banking app. I also build platforms businesses rely on, from wedding reservations to vehicle auctioning logistics. Graduating June 2028.",
    description:
        "Milan White is a software engineer and University of Toronto co-op student who works on backend systems, Android and machine learning.",
    github: "https://github.com/MilanWhite",
    githubUser: "MilanWhite",
    source: "https://github.com/MilanWhite/milan-white-portfolio-v2",
    linkedin: "https://www.linkedin.com/in/milan-white",
    email: "milan.white.25@gmail.com",
};

export type Job = {
    company: string;
    role: string;
    dates: string;
    logo: ImageMetadata;
    points: string[];
};

export const experience: Job[] = [
    {
        company: "Xplode",
        role: "Junior ML Backend Engineer",
        dates: "May 2026 - Aug 2026",
        logo: xplode,
        points: [
            "Worked on the backend for a real-time speech translation app covering 16 languages.",
            "Improved language routing accuracy by 22% (relative) by combining a redesigned ECAPA-TDNN model with two NVIDIA NeMo models, keeping routing under 100 ms.",
            "Built recovery logic so speech isn't lost when someone switches languages.",
            "Built PyTorch training and evaluation pipelines over about 1,600 hours of speech.",
        ],
    },
    {
        company: "CIBC",
        role: "Software Developer Co-op",
        dates: "Jan 2026 - Apr 2026",
        logo: cibc,
        points: [
            "Protected payment and login screens in the Android banking app from tapjacking.",
            "Integrated a fraud detection SDK in Kotlin that uses behavioural biometrics.",
            "Mapped how the native Android, Kotlin Multiplatform and WebView parts of the app connect.",
            "Replaced unreliable tests with Robolectric tests that mock the database correctly.",
        ],
    },
    {
        company: "OST Service Ltd.",
        role: "Contract Software Developer",
        dates: "Jun 2025 - January 2026",
        logo: ost,
        points: [
            "Built and run the platform 10+ buyers use to follow their cars from auction to delivery.",
            "Built the Flask and PostgreSQL API, the React front end and AWS Cognito sign-in.",
            "Cut thumbnail sizes by 95% across 12,000+ photos by switching to WebP.",
        ],
    },
    {
        company: "White Finances & Consulting Inc.",
        role: "Software Developer & IT Administrator",
        dates: "Nov 2024 - Jan 2026",
        logo: wfc,
        points: [
            "Built an internal time-tracking and worklog app with location-based clock-in.",
            "Added admin tools, timesheet exports and automated cloud backups.",
            "Handled day-to-day IT support.",
        ],
    },
];

export const education = {
    school: "University of Toronto",
    dates: "Expected June 2028",
    degree: "Honours BSc, Computer Science (Software Engineering Stream, Co-op), Statistics Major",
    details: [
        "3.85/4.00 GPA, Dean's List",
        "University of Toronto Scholar, 2024",
        "Co-President of Tech Founders (UTSC)",
    ],
};

export const techStack = [
    {
        label: "Languages",
        items: ["Python", "TypeScript", "Kotlin", "C", "C++", "Java", "JavaScript", "SQL"],
    },
    {
        label: "Web & Backend",
        items: ["React", "Next.js", "Flask", "FastAPI"],
    },
    {
        label: "Android",
        items: ["Android SDK", "Jetpack Compose"],
    },
    {
        label: "Machine Learning",
        items: ["PyTorch", "NVIDIA NeMo", "Hugging Face Transformers", "XGBoost"],
    },
    {
        label: "Cloud & Data",
        items: ["AWS", "Google Cloud", "PostgreSQL", "Supabase"],
    },
    {
        label: "Tools",
        items: ["Linux", "Git", "Bash", "GitHub Actions"],
    },
];
