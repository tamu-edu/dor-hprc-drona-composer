import React, { useState, useEffect, useRef } from "react";
import { Text, Select, Picker } from "./schemaRendering/schemaElements/index";
import Composer from "./schemaRendering/Composer";
import { RetrieverFailuresProvider } from "./schemaRendering/RetrieverFailures";
import MultiPaneTextArea from "./MultiPaneTextArea";
import { additionalFilesPreview } from "./previewPaneOrder";
import ErrorAlert from "./ErrorAlert";
import SplitScreenModal from "./SplitScreenModal";
import ConfirmationModal from "./ConfirmationModal";
import RequiredFieldsModal from "./RequiredFieldsModal";
import GenerateBar, { isGenerateShortcut } from "./GenerateBar";
import { dialogOpen, isTypingTarget, matchesShortcut, useDocumentKeydown } from "./shortcuts";
import { revealField } from "./schemaRendering/utils/revealField";
import { useJobSocket } from "./hooks/useJobSocket";
import { validateRequiredFields, getAllFields } from "./schemaRendering/utils/fieldUtils";
import { useEnvironment } from "./environment/EnvironmentContext";
import { MODE_FIELD, manageHref, manageValues } from "./environment/manageUrl";
import { DEFAULT_BUTTON_LABELS } from "./schemaRendering/utils/buttonLabels";
import "./styles/JobComposerEnvSplitStyles.js";


function JobComposer({
  error,
  setError,
  formRef,
  previewRef,
  multiPaneRef,
  showSplitScreenModal,
  setShowSplitScreenModal,
  setDronaJobId,
  dronaJobId,
  pendingNewPreview,
  setPendingNewPreview,
  ...props
}) {
  const [isSplitScreenMinimized, setIsSplitScreenMinimized] = useState(false);
  const [showConfirmationModal, setShowConfirmationModal] = useState(false);
  const [showRequiredFieldsModal, setShowRequiredFieldsModal] = useState(false);
  const [missingRequiredFields, setMissingRequiredFields] = useState([]);
  // Visible required fields that are still empty, live from the form (Generate bar hint)
  const [liveMissingFields, setLiveMissingFields] = useState([]);
  const [hasSubmittedCurrentPreview, setHasSubmittedCurrentPreview] = useState(false);

  const [workflowMode, setWorkflowmode] = useState(null)
  // Workflow button text; the schema's visible buttonLabels element sets it (see Composer)
  const [buttonLabels, setButtonLabels] = useState(DEFAULT_BUTTON_LABELS);

  const {
    lines,
    rawOutput,
    htmlOutput,
    isConnected,
    status,
    submittedWorkflow,
    submitJob,
    reset,
    sendInput
  } = useJobSocket();
  const { selectEnvironment, setLeaveGuard } = useEnvironment();

  const isJobRunning = status === 'submitting' || status === 'running';

  // "Has changes" (from the Composer): the browser asks before a reload or a closed tab
  const [formHasChanges, setFormHasChanges] = useState(false);
  useEffect(() => {
    if (!formHasChanges) return undefined;
    const onLeave = (e) => { e.preventDefault(); e.returnValue = ""; return ""; };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [formHasChanges]);

  // Before the form is replaced (another environment, All environments, a recent workflow), ask
  // when something would be lost: form changes, a generated preview that wasn't run, or a run
  // that is still showing its output. leaveConfirm: {proceed, title, message, confirmText}.
  const [leaveConfirm, setLeaveConfirm] = useState(null);
  const leaveStateRef = useRef({});
  leaveStateRef.current = { formHasChanges, isJobRunning, unrunPreview: showSplitScreenModal && status === null };
  useEffect(() => {
    setLeaveGuard((proceed) => {
      const { formHasChanges: changed, isJobRunning: running, unrunPreview } = leaveStateRef.current;
      if (running) {
        setLeaveConfirm({
          proceed,
          title: "A run is still in progress",
          message: "Its output is still showing in the preview. If you leave, the output closes here; the run itself keeps going.",
          confirmText: "Leave",
        });
        return true;
      }
      if (changed || unrunPreview) {
        setLeaveConfirm({
          proceed,
          title: "Discard your changes?",
          message: changed && unrunPreview
            ? "Your changes to this form and the generated scripts will be lost."
            : changed ? "Your changes to this form will be lost." : "The generated scripts in the preview will be lost.",
          confirmText: "Discard",
        });
        return true;
      }
      return false;
    });
    return () => setLeaveGuard(null);
  }, [setLeaveGuard]);
  const confirmLeave = () => {
    const proceed = leaveConfirm?.proceed;
    setLeaveConfirm(null);
    proceed?.();
  };

  // A new form (another environment, or the same one picked again) closes the preview: its
  // scripts, job id and run output belong to the form that was there. Without this, a minimized
  // preview would Run the old environment's scripts with the new environment's form.
  const closePreviewForNewForm = () => {
    setPreviewNote("");
    setShowSplitScreenModal(false);
    setIsSplitScreenMinimized(false);
    reset();
    setHasSubmittedCurrentPreview(false);
    props.setPanes?.([{ title: "", name: "", content: "" }]);
    setDronaJobId?.(null);
  };
  const lastInstanceRef = useRef(props.envInstanceId);
  useEffect(() => {
    if (lastInstanceRef.current === props.envInstanceId) return;
    lastInstanceRef.current = props.envInstanceId;
    if (showSplitScreenModal || dronaJobId) closePreviewForNewForm();
  }, [props.envInstanceId]);
  // The start page: the form is gone, so a preview that wasn't run goes too. One that ran stays
  // (hidden with the pane), so its output keeps going.
  const hasEnvironment = !!props.environment?.env;
  useEffect(() => {
    if (!hasEnvironment && showSplitScreenModal && status === null) closePreviewForNewForm();
  }, [hasEnvironment]);
  // The preview covers the form: the form's own keys (Generate, F8) stay quiet
  const previewShown = showSplitScreenModal && !isSplitScreenMinimized;
  const isSubmitDisabled = hasSubmittedCurrentPreview || isJobRunning;

  useEffect(() => {
    console.log("hasSubmittedCurrentPreview changed ->", hasSubmittedCurrentPreview);
  }, [hasSubmittedCurrentPreview]);

  const getFormData = () => {
    const paneRefs = multiPaneRef.current?.getPaneRefs();
    if (!paneRefs) return null;

    if (props.jobStatus === "rerun") {
      const data = { ...(props.rerunInfo || {}) };
      const paneRefs = multiPaneRef.current?.getPaneRefs();
      const additionalFiles = {};

      if (paneRefs) {
        paneRefs.forEach((ref) => {
          if (!ref.current) return;

          const current = ref.current;
          const name = current.getAttribute("name");

          if (name === "driver") {
            data.driver = current.value;
          } else if (name === "run_command") {
            data.run_command = current.value;
            data.script = current.value;
          } else if (name) {
            additionalFiles[name] = current.value;
          }
        });
      }

      const envName =
        data.env_name ||
        data.runtime ||
        data.runtime_label ||
        data.form_data?.env_name ||
        data.form_data?.runtime?.value ||
        data.form_data?.runtime?.label ||
        "";

      const envDir =
        data.env_dir ||
        data.form_data?.env_dir ||
        "";

      const formData = new FormData();

      const appendIfPresent = (key, value) => {
        if (value !== null && value !== undefined && value !== "") {
          formData.append(key, String(value));
        }
      };

      appendIfPresent("name", data.name);
      appendIfPresent("location", data.location);
      appendIfPresent("runtime", envName);
      appendIfPresent("runtime_label", envName);
      appendIfPresent("env_name", envName);
      appendIfPresent("env_dir", envDir);
      appendIfPresent("job_id", data.job_id);
      appendIfPresent("drona_job_id", data.drona_job_id || data.job_id);
      appendIfPresent("original_job_id", data.original_job_id);
      appendIfPresent("driver", data.driver);
      appendIfPresent("run_command", data.run_command || data.script);

      formData.append("additional_files", JSON.stringify(additionalFiles));
      formData.append("additional_files_preview", JSON.stringify(additionalFilesPreview(props.panes)));

      if (props.globalFiles) {
        props.globalFiles.forEach((file) => {
          formData.append("files[]", file);
        });
      }

      return formData;
    }
    else {
      const formData = new FormData(formRef.current)
      const additional_files = {};

      paneRefs.forEach((ref) => {
        if (ref.current) {
          const current = ref.current;
          const name = current.getAttribute("name");

          if (name === "driver" || name === "run_command") {
            formData.append(name, current.value);
          } else {
            additional_files[name] = current.value;
          }
        }
      });

      formData.append("additional_files", JSON.stringify(additional_files));
      formData.append("additional_files_preview", JSON.stringify(additionalFilesPreview(props.panes)));

      if (props.environment && props.environment.src) {
        formData.append("env_dir", props.environment.src);
        formData.append("env_name", props.environment.env);
      }

      if (props.globalFiles && props.globalFiles.length > 0) {
        props.globalFiles.forEach((file) => {
          formData.append("files[]", file);
        });
      }

      // For new jobs, include drona_job_id from preview if available
      formData.set("drona_job_id", dronaJobId);
      const location = formData.get("location");
      console.log("HERE IS THE Location: ", location);

      if (location == null) {
        if (props.previewLocation) formData.set("location", props.previewLocation);
        console.log("HERE IS THE NEW Location: ", formData.get("location"));

      }

      return formData;
    }
  }


  // Generate & Run (Ctrl+Shift+Enter): Generate, then Run by itself once the preview has loaded.
  // Notes and warnings don't stop it; errors do (the preview then stays open with Run, as after
  // Generate). Not for a minimized preview: there the restore/overwrite question comes first.
  const [autoRunPending, setAutoRunPending] = useState(false);
  const [previewNote, setPreviewNote] = useState("");
  const onPreviewDone = (ok, messages) => {
    if (!ok) return;
    if ((messages || []).some((m) => m.type === "error")) {
      setPreviewNote("Not run: the preview has errors (see above)");
      return;
    }
    setAutoRunPending(true);
  };
  useEffect(() => {
    if (!autoRunPending) return;
    setAutoRunPending(false);
    handleSubmit({ preventDefault: () => {} });
  }, [autoRunPending]);

  // Ctrl+Enter generates, Ctrl+Shift+Enter generates and runs: anywhere on the page while an
  // environment's form is shown, except in a text field outside the form (e.g. the environment
  // search) and while the preview or another dialog is on top (the preview has its own keys)
  useDocumentKeydown((e) => {
    const generate = isGenerateShortcut(e);
    const generateRun = !generate && matchesShortcut(e, "generateRun");
    if (!generate && !generateRun) return;
    if (previewShown || dialogOpen() || !formRef.current) return;
    if (isTypingTarget(e.target) && !formRef.current.contains(e.target)) return;
    e.preventDefault();
    if (e.repeat) return; // held down, e.g. still from Open in Manage: one press is one step
    handlePreview(generateRun ? { autoRun: true } : undefined);
  }, !!(props.environment && props.environment.env));

  // A successful run resets the fields flagged resetAfterSubmit (e.g. a Manage action and its
  // delete checkboxes), so the next Generate can't repeat the action by accident. A failed run
  // keeps them, so it can be fixed and tried again.
  useEffect(() => {
    if (status !== "completed") return;
    props.composerRef?.current?.resetAfterSubmit?.();
    // The run saved the values in its workflow record: no unsaved changes now
    props.composerRef?.current?.markSaved?.();
  }, [status]);

  const handlePreview = (options) => {
    const autoRun = options?.autoRun === true;
    setPreviewNote("");
    // Validate required fields before showing preview
    if (!props.environment || !props.environment.env) {
      setError("Please choose an environment before preview.");
      return;
    }
    if (props.composerRef?.current) {
      const currentFields = props.composerRef.current.getFields();
      const validation = validateRequiredFields(currentFields);
      if (!validation.isValid) {
        setMissingRequiredFields(validation.missingFields);
        setShowRequiredFieldsModal(true);
        return;
      }
    }

    if (isSplitScreenMinimized) {
      setShowConfirmationModal(true);
      return;
    }

    if (props.handlePreview) {
      props.handlePreview(autoRun ? onPreviewDone : null);
    }
    setShowSplitScreenModal(true);
  };

  const handleConfirmOverwrite = () => {
    setShowConfirmationModal(false);
    setIsSplitScreenMinimized(false);
    reset();
    setHasSubmittedCurrentPreview(false);
    if (setDronaJobId && dronaJobId) {
      setDronaJobId(dronaJobId + "*");
      setPendingNewPreview(true);
    }

    if (!pendingNewPreview && props.handlePreview) {
      props.handlePreview(null);
    }
    setShowSplitScreenModal(true);
  };

  const handleConfirmRestore = () => {
    setShowConfirmationModal(false);
    setIsSplitScreenMinimized(false);
    setShowSplitScreenModal(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!props.environment || !props.environment.env) {
      setError("Please choose an environment before submitting.");
      return;
    }

    // Block submission if job has already been submitted from this preview
    if (status !== null) {
      return;
    }

    // Validate required fields before submission
    if (props.composerRef?.current) {
      const currentFields = props.composerRef.current.getFields();
      const validation = validateRequiredFields(currentFields);
      if (!validation.isValid) {
        setMissingRequiredFields(validation.missingFields);
        setShowRequiredFieldsModal(true);
        return;
      }
    }

    const formData = getFormData();
    if (!formData) {
      alert("Error preparing form data.");
      return;
    }

    if (isSplitScreenMinimized) {
      setIsSplitScreenMinimized(false);
      setShowSplitScreenModal(true);
    }

    // Start the job submission - modal stays open to show streaming
    const action = formRef.current.getAttribute("action");
    setHasSubmittedCurrentPreview(true);
    console.log("Submitting form data:");
    for (const [key, value] of formData.entries()) {
      console.log(key, value);
    }
    submitJob(action, formData);
  };

  const handleCloseSplitScreenModal = () => {
    setPreviewNote("");
    setShowSplitScreenModal(false);
    setIsSplitScreenMinimized(false);
    reset();
    setHasSubmittedCurrentPreview(false);
    if (setDronaJobId && dronaJobId) {
      setDronaJobId(dronaJobId + "*");
    }
  };

  // "Open in Manage" after a successful Run, for environments with the shared create/manage
  // form (others have no Manage mode to open), unless the page turns it off (buttonLabels "manage": false)
  const hasManageMode = () => {
    const fields = props.composerRef?.current?.getFields?.();
    return !!fields && getAllFields(fields).some((field) => field.name === MODE_FIELD);
  };
  const manageLink = buttonLabels.manage && status === "completed" && submittedWorkflow && props.environment?.env && hasManageMode()
    ? {
        label: buttonLabels.manage,
        href: manageHref(props.environment.env, submittedWorkflow.id),
        onOpen: () => {
          const values = manageValues(submittedWorkflow.id, submittedWorkflow.name);
          handleCloseSplitScreenModal();
          selectEnvironment(props.environment, { values });
        },
      }
    : null;

  const handleMinimizeSplitScreenModal = () => {
    setIsSplitScreenMinimized(true);
  };

  const handleExpandSplitScreenModal = () => {
    setIsSplitScreenMinimized(false);
  };

  return (
    // The workflow pane. The page frame around it (sidebar, footer, config gate) is AppShell.
    <div className="workflow-pane">
      {error && <ErrorAlert error={error} onClose={() => setError(null)} />}
      {props.envWarning && (
        <div className="alert alert-warning alert-dismissible mb-2" role="alert">
          {props.envWarning}
          <button type="button" className="close" aria-label="Close" onClick={props.onDismissEnvWarning}>
            <span aria-hidden="true">&times;</span>
          </button>
        </div>
      )}
      <RetrieverFailuresProvider>
      <form
        ref={formRef}
        className="form"
        role="form"
        id="slurm-config-form"
        autoComplete="off"
        method="POST"
        encType="multipart/form-data"
        onSubmit={handleSubmit}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          // A plain Enter must not submit the form. Ctrl+Enter / Ctrl+Shift+Enter are handled on
          // the document (below), so they also work when nothing in the form has the focus.
          e.preventDefault();
        }}
        action={document.dashboard_url + "/jobs/composer/submit"}
        style={{ width: '100%' }}
      >
        <div id="job-content" style={{ maxWidth: '100%' }}>
                    {!props.environment || !props.environment.env ? (
                      <div className="empty-form-pane">
                        Pick an environment from the menu above to start.
                      </div>
                    ) : (
                      <>
                        <input
                          type="hidden"
                          name="runtime_label"
                          value={props.environment.env}
                        />
                        <input
                          type="hidden"
                          name="runtime"
                          value={props.environment.env}
                        />
                        
                        <Composer
                          key={props.envInstanceId}
                          environment={props.environment || {}}
                          fields={props.fields}
                          onFileChange={props.handleUploadedFiles}
                          setError={setError}
                          ref={props.composerRef}
                          onButtonLabelsChange={setButtonLabels}
                          sync_job_name={props.sync_job_name}
                          runLocation={props.runLocation}
                          setRunLocation={props.setRunLocation}
                          customRunLocation={props.customRunLocation}
                          setLocationPickedByUser={props.setLocationPickedByUser}
                          onLocationPicked={props.onLocationPicked}
                          locationPickedByUser={props.locationPickedByUser}
                          handleRerun={props.handleRerun}
                          handleForm={props.handleForm}
                          pendingValues={props.pendingValues}
                          onChangesChange={setFormHasChanges}
                          onPendingApplied={props.onPendingApplied}
                          watchFields={props.watchFields}
                          onWatchedValuesChange={props.onWatchedValuesChange}
                          onMissingRequiredChange={setLiveMissingFields}
                        />
                        {props.environment && props.environment.env !== "" && (
                          <GenerateBar
                            label={buttonLabels.preview}
                            onGenerate={() => handlePreview()}
                            onGenerateRun={() => handlePreview({ autoRun: true })}
                            missing={liveMissingFields}
                            onJumpToMissing={(field) => revealField(formRef.current, field.name)}
                            keysActive={!previewShown}
                          />
                        )}
                      </>
                    )}
        </div>
      </form>
      </RetrieverFailuresProvider>

      <SplitScreenModal
        isOpen={showSplitScreenModal}
        onClose={handleCloseSplitScreenModal}
        onMinimize={handleMinimizeSplitScreenModal}
        onExpand={handleExpandSplitScreenModal}
        forceMinimized={isSplitScreenMinimized}
        // Preview props
        messages={props.messages}
        multiPaneRef={multiPaneRef}
        panes={props.panes}
        setPanes={props.setPanes}
        // Streaming props
        outputLines={lines}
        rawOutput={rawOutput}
        htmlOutput={htmlOutput}
        status={status}
        // Workflow
        onSubmit={handleSubmit}
        // Job control
        isJobRunning={isJobRunning}
        isSubmitDisabled={isSubmitDisabled}
        submitLabel={buttonLabels.submit}
        title={buttonLabels.title}
        manageLink={manageLink}
        runLocation={props.previewLocation}
        statusNote={previewNote}
      />

      <ConfirmationModal
        isOpen={showConfirmationModal}
        onClose={() => setShowConfirmationModal(false)}
        onConfirm={handleConfirmRestore}
        onCancel={handleConfirmOverwrite}
        title="Existing Preview Found"
        message="An existing was preview found. Would you like to restore it?"
        confirmText="Restore"
        cancelText="Create New"
      />

      <ConfirmationModal
        isOpen={!!leaveConfirm}
        onClose={() => setLeaveConfirm(null)}
        onConfirm={confirmLeave}
        onCancel={() => setLeaveConfirm(null)}
        title={leaveConfirm?.title}
        message={leaveConfirm?.message}
        confirmText={leaveConfirm?.confirmText}
        cancelText="Stay"
      />

      <RequiredFieldsModal
        isOpen={showRequiredFieldsModal}
        onClose={() => setShowRequiredFieldsModal(false)}
        missingFields={missingRequiredFields}
      />
      
    </div>
    
  );
}

export default JobComposer;
