import "./styles/index.css";

let application: { dispose(): void } | undefined;

async function start(): Promise<void> {
  try {
    const { bootstrap } = await import("./app/bootstrap");

    application = bootstrap();

    /*
     * The independent HTML startup handler may already have
     * reported an uncaught startup error.
     */
    if (document.documentElement.dataset.startup === "error") {
      application.dispose();
      application = undefined;
      return;
    }

    window.dispatchEvent(new Event("tcl-startup-ready"));
  } catch (error) {
    try {
      application?.dispose();
    } catch (cleanupError) {
      console.error("Startup cleanup failed:", cleanupError);
    } finally {
      application = undefined;

      window.dispatchEvent(new Event("tcl-startup-error"));
    }

    console.error("Application startup failed:", error);
  }
}

void start();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    application?.dispose();
    application = undefined;
  });

  import.meta.hot.accept(() => {
    window.location.reload();
  });
}
