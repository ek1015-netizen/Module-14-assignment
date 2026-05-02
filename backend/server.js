import dotenv from "dotenv";
dotenv.config();

import express from "express";
import axios from "axios";
import cors from "cors";

const app = express();

// Allow frontend (Vite) to connect
app.use(
  cors({
    origin: ["http://localhost:5173"],
  })
);

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

const RAPIDAPI_KEY = process.env.RAPIDAPI_KEY;
const RAPIDAPI_HOST = "jsearch.p.rapidapi.com";

// Build search query
function buildJSearchQuery({ query, location }) {
  const q = (query ?? "").toString().trim();
  const loc = (location ?? "").toString().trim();

  if (!q && !loc) return "";
  if (q && !loc) return q;
  if (!q && loc) return `jobs in ${loc}`;

  return `${q} jobs in ${loc}`;
}

// GET /jobs endpoint
app.get("/jobs", async (req, res) => {
  try {
    if (!RAPIDAPI_KEY) {
      return res.status(500).json({
        error: "Missing RAPIDAPI_KEY on server",
      });
    }

    const {
      query,
      location,
      page = "1",
      num_pages = "1",
      country = "us",
      date_posted = "all",
      employment_type = "all",
    } = req.query;

    const builtQuery = buildJSearchQuery({ query, location });

    if (!builtQuery) {
      return res.status(400).json({
        error: "Please provide query and/or location",
      });
    }

    const response = await axios.get(`https://${RAPIDAPI_HOST}/search`, {
      params: {
        query: builtQuery,
        page,
        num_pages,
        country,
        date_posted,
      },
      headers: {
        "Content-Type": "application/json",
        "x-rapidapi-host": RAPIDAPI_HOST,
        "x-rapidapi-key": RAPIDAPI_KEY,
      },
    });

    const rawJobs = response?.data?.data ?? [];

    let jobs = rawJobs.map((j) => ({
      id:
        j.job_id ??
        j.job_apply_link ??
        `${j.employer_name ?? ""}-${j.job_title ?? ""}`,
      title: j.job_title ?? "",
      company: j.employer_name ?? "",
      location:
        j.job_city || j.job_state || j.job_country
          ? [j.job_city, j.job_state, j.job_country]
              .filter(Boolean)
              .join(", ")
          : j.job_location ?? "",
      employmentType: j.job_employment_type ?? "",
      postedAt: j.job_posted_at_datetime_utc ?? "",
      description: j.job_description ?? "",
      applyLink: j.job_apply_link ?? j.job_google_link ?? "",
      source: j.job_publisher ?? "",
    }));

    if (employment_type && employment_type !== "all") {
      jobs = jobs.filter((job) =>
        job.employmentType
          ?.toLowerCase()
          .includes(employment_type.toLowerCase())
      );
    }

    res.json({
      query: {
        query: builtQuery,
        page: Number(page),
        num_pages: Number(num_pages),
        country,
        date_posted,
        employment_type,
      },
      jobs,
    });
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status ?? 500;
      const message =
        (error.response?.data &&
        typeof error.response.data === "object" &&
        "message" in error.response.data
          ? error.response.data.message
          : undefined) ?? error.message;

      console.error("JSearch request failed:", status, message);

      return res.status(status).json({
        error: "Failed to fetch jobs",
        upstream: { status, message },
      });
    }

    console.error(error);
    res.status(500).json({ error: "Failed to fetch jobs" });
  }
});

app.post("/cover-letter", async (req, res) => {
  try {
    const { job, resumeText } = req.body;

    const coverLetter = `
Dear Hiring Manager,

I am excited to apply for the ${job.title} position at ${job.company}. Based on my experience and background, I believe I am a strong fit for this role.

${resumeText ? "My resume highlights relevant skills and experience that align with the job requirements." : ""}

I am confident in my ability to contribute effectively to your team.

Thank you for your time and consideration.

Sincerely,
[Your Name]
`;

    res.json({ coverLetter });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to generate cover letter" });
  }
});

const PORT = 5050;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});