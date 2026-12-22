(function () {
  "use strict";

  const JSPDF_SOURCES = [
    "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
    "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js",
  ];
  const AUTOTABLE_SOURCES = [
    "https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js",
    "https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js",
  ];
  const SCRIPT_TIMEOUT_MS = 15000;
  let loadingPromise = null;

  function getJsPDF() {
    return window.jspdf && window.jspdf.jsPDF;
  }

  function hasAutoTable() {
    const jsPDFCtor = getJsPDF();
    return Boolean(jsPDFCtor && jsPDFCtor.API && typeof jsPDFCtor.API.autoTable === "function");
  }

  function loadFromSources(name, sources, isReady) {
    if (isReady()) return Promise.resolve();

    return (async function () {
      const failures = [];

      for (const src of sources) {
        try {
          await new Promise(function (resolve, reject) {
            const script = document.createElement("script");
            let settled = false;
            const timeoutId = window.setTimeout(function () {
              finish(new Error("Timed out loading " + name + "."));
            }, SCRIPT_TIMEOUT_MS);

            function finish(error) {
              if (settled) return;
              settled = true;
              window.clearTimeout(timeoutId);
              script.onload = null;
              script.onerror = null;

              if (error) {
                script.remove();
                reject(error);
              } else {
                resolve();
              }
            }

            script.async = true;
            script.src = src;
            script.dataset.vsasPdfLibrary = name;
            script.onload = function () {
              if (isReady()) {
                finish();
              } else {
                finish(new Error(name + " did not initialize after loading."));
              }
            };
            script.onerror = function () {
              finish(new Error("The browser could not load " + name + "."));
            };
            document.head.appendChild(script);
          });
          return;
        } catch (error) {
          failures.push({ src: src, error: error });
        }
      }

      const error = new Error("Unable to load the " + name + " PDF dependency from the configured sources.");
      error.name = "PdfLibraryLoadError";
      error.failures = failures;
      throw error;
    })();
  }

  function load() {
    if (hasAutoTable()) return Promise.resolve(getJsPDF());
    if (loadingPromise) return loadingPromise;

    loadingPromise = (async function () {
      await loadFromSources("jsPDF", JSPDF_SOURCES, function () {
        return Boolean(getJsPDF());
      });
      await loadFromSources("jsPDF-AutoTable", AUTOTABLE_SOURCES, hasAutoTable);
      return getJsPDF();
    })().catch(function (error) {
      loadingPromise = null;
      throw error;
    });

    return loadingPromise;
  }

  function getErrorMessage(error, phase) {
    if (error && error.name === "PdfLibraryLoadError") {
      return "The PDF generation library could not be loaded from the available sources. Please try again later.";
    }

    const rawStatus = error && (error.status || error.statusCode);
    const status = rawStatus == null ? NaN : Number(rawStatus);
    const code = String(error && error.code || "");
    const message = String(error && error.message || error || "");

    if (status === 401 || status === 403 || code === "42501" || code === "PGRST301") {
      return "Access denied. You do not have permission to export this attendance report.";
    }

    if (
      status >= 500 ||
      status === 0 ||
      ((phase === "data" || phase === "document") && error instanceof TypeError) ||
      /failed to fetch|network|timeout|temporar|connection|offline/i.test(message)
    ) {
      return "A temporary server or network error prevented the report from being completed. Please try again shortly.";
    }

    if (phase === "document") {
      return "The PDF document could not be loaded. It may be unavailable or temporarily inaccessible.";
    }
    if (phase === "data") {
      return "Attendance data could not be retrieved for this report. Please try again.";
    }
    if (phase === "generation") {
      return "The report could not be generated as a valid PDF. Its data may be invalid or unsupported.";
    }

    return "PDF export could not be completed. Please try again.";
  }

  window.VSASPdf = {
    load: load,
    getErrorMessage: getErrorMessage,
  };
})();
