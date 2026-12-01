import fs from "node:fs/promises";
import path from "node:path";
import * as cheerio from "cheerio";

const DIST = path.resolve("dist");

const pages = [
    { file: "index.html", title: "Homepage", url: "/" },
    { file: "resume/index.html", title: "Résumé", url: "/resume/" },
    {
        file: "accomplishments/index.html",
        title: "Accomplishments",
        url: "/accomplishments/"
    },
    { file: "life/index.html", title: "Life", url: "/life/" },
    { file: "travel/index.html", title: "Travel", url: "/travel/" },
    { file: "hyrox/index.html", title: "HYROX", url: "/hyrox/" }
];

const knowledge = [];

function normalize(text) {
    return text.replace(/\s+/g, " ").trim();
}

function chunkText(text, maxWords = 140, overlap = 25) {
    const words = normalize(text).split(/\s+/).filter(Boolean);
    const chunks = [];

    for (
        let i = 0;
        i < words.length;
        i += maxWords - overlap
    ) {
        chunks.push(
            words.slice(i, i + maxWords).join(" ")
        );

        if (i + maxWords >= words.length) break;
    }

    return chunks;
}

for (const page of pages) {
    try {
        const html = await fs.readFile(
            path.join(DIST, page.file),
            "utf8"
        );

        const $ = cheerio.load(html);

        $(
            "script, style, noscript, iframe, nav, footer, " +
            "form, button, svg, template, dialog, [hidden], " +
            "[aria-hidden='true'], [data-no-index], " +
            "#portfolio-assistant"
        ).remove();

        const main = $("main");

        if (!main.length) {
            console.warn(
                `Skipped ${page.title}: no main element found`
            );
            continue;
        }

        main.find(
            "p, h1, h2, h3, h4, li, div, section, td, th, br"
        ).each((_, element) => {
            $(element).append(" ");
        });

        const text = normalize(main.text());

        if (!text) continue;

        const chunks = chunkText(text);

        chunks.forEach((chunk, index) => {
            knowledge.push({
                id: `${page.title}-${index}`,
                topic: page.title,
                keywords: [page.title],
                answer: chunk,
                source: page.title,
                url: page.url
            });
        });

        console.log(
            `Indexed ${page.title}: ${chunks.length} passages`
        );

    } catch (error) {
        console.warn(
            `Could not index ${page.title}: ${error.message}`
        );
    }
}

// Include only visible, public personal posts.
try {
    const content = JSON.parse(
        await fs.readFile("src/data/content.json", "utf8")
    );

    const posts = Array.isArray(content)
        ? content
        : content.posts ?? [];

    for (const post of posts) {
        if (post.hidden || post.private || post.draft) continue;

        if (
            typeof post.title !== "string" ||
            !post.id ||
            !post.collection
        ) continue;

        const text = normalize([
            post.title,
            post.date,
            post.caption
        ].filter(value => typeof value === "string").join(". "));

        if (!text) continue;

        chunkText(text).forEach((chunk, index) => {
            knowledge.push({
                id: `post-${post.id}-${index}`,
                topic: post.title,
                keywords: [
                    post.title,
                    post.collection
                ],
                answer: chunk,
                source: post.title,
                url:
                    `/life/#collection-${encodeURIComponent(post.collection)}` +
                    `/post-${encodeURIComponent(post.id)}`
            });
        });
    }

} catch (error) {
    console.warn(
        `Could not index personal posts: ${error.message}`
    );
}

if (!knowledge.length) {
    throw new Error("No portfolio content was indexed.");
}

await fs.writeFile(
    path.join(DIST, "knowledge.json"),
    JSON.stringify(knowledge, null, 2),
    "utf8"
);

console.log(
    `Knowledge index generated: ${knowledge.length} passages`
);