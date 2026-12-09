const { resolve } = require("path");
const { src, dest, watch } = require("gulp");

const if_ = require("gulp-if");
const sourcemaps = require("gulp-sourcemaps");
const sass = require("gulp-sass")(require("sass"));
const postcss = require("gulp-postcss");
const combineQueries = require("postcss-sort-media-queries");
const touch = require("gulp-touch-fd");
const cleanCSS = require("gulp-clean-css");

// Debug/Development flag
const isDev = () => !!process.env.DEBUG;

// compute absolute path to the source and target compilation directories
const assetsDir = resolve(__dirname, "ckanext/files_upload_widget/assets");
const srcDir = resolve(assetsDir, "scss");
const destDir = resolve(assetsDir, "css");

const build = () =>
    // main.scss: the modal of the widget, display.scss: the saved files on the page of an entity
    src([resolve(srcDir, "main.scss"), resolve(srcDir, "display.scss")])
        .pipe(if_(isDev, sourcemaps.init()))

        .pipe(
            sass({
                loadPaths: ["node_modules"],
                silenceDeprecations: ["import", "legacy-js-api", "color-functions"],
            }).on("error", sass.logError),
        )

        // combine media-queries, mobile-first
        .pipe(postcss([combineQueries]))

        // sourcemaps in development, minification in production
        .pipe(
            if_(
                isDev,
                sourcemaps.write(),
                cleanCSS({
                    level: 2,
                    format: {
                        breaks: { afterProperty: true, afterRuleBegins: true },
                    },
                }),
            ),
        )

        .pipe(dest(destDir))

        // force CKAN cache invalidation
        .pipe(touch());

const watchStyles = () =>
    watch(resolve(srcDir, "**/*.scss"), { ignoreInitial: false }, build);

exports.dev = watchStyles;
exports.build = build;
