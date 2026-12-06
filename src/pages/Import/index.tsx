import { DesktopImportWorkspace } from "@/features/import/DesktopImportWorkspace";

import { useImportController } from "./useImportController";
import { useImportTable } from "./useImportTable";
import { MobileImportWorkspace } from "./MobileImportWorkspace";
import { ImportDialogs } from "./ImportDialogs";

export default function ImportPage() {
  const controller = useImportController();
  const table = useImportTable(controller);
  const {
    android,
    workspaceRef,
    layout,
    jobs,
    input,
    url,
    setUrl,
    submit,
    busy,
    inputError,
    date,
    setDate,
    refresh,
    fetching,
    loading,
    error,
    notificationError,
    maintenanceWarning,
  } = controller;
  return (
    <>
      {android ? (
        <MobileImportWorkspace controller={controller} table={table} />
      ) : (
        <>
          <DesktopImportWorkspace
            workspaceRef={workspaceRef}
            layout={layout}
            table={table}
            jobs={jobs}
            inputRef={input}
            url={url}
            onUrlChange={setUrl}
            onSubmit={submit}
            busy={busy}
            inputError={inputError}
            date={date}
            onDateChange={setDate}
            onRefresh={refresh}
            fetching={fetching}
            loading={loading}
            error={error}
            notificationError={notificationError}
            maintenanceWarning={maintenanceWarning}
          />
        </>
      )}
      <ImportDialogs controller={controller} />
    </>
  );
}
