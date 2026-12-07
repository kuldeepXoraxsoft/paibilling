import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Box,
  ButtonGroup,
  Button,
  Card,
  CardBody,
  Flex,
  FormControl,
  FormLabel,
  Grid,
  HStack,
  Input,
  Spinner,
  Switch,
  Text,
  VStack,
  Wrap,
  WrapItem,
} from "@chakra-ui/react";
import { FiEdit3, FiEye, FiRotateCcw, FiSave, FiSend } from "react-icons/fi";
import useNotify from "../../../utils/notify";
import {
  fetchEmailTemplate,
  fetchEmailTemplates,
  previewEmailTemplate,
  resetEmailTemplate,
  saveEmailTemplate,
  sendEmailTemplateTest,
} from "../../../utils/api";
import ActionButton from "../../../components/Button";
import ConfirmDialog from "../../../components/modals/ConfirmDialog";
import { CARD_PROPS, FORM_LABEL_PROPS, INPUT_PROPS } from "../Constants";
import SectionHeader from "../components/SectionHeader";
import RichTextEditor, { VariableMenu } from "../components/RichTextEditor";

const pickDraft = (t) => ({
  subject: t.subject ?? "",
  bodyHtml: t.bodyHtml ?? "",
  footerHtml: t.footerHtml ?? "",
  isActive: t.isActive !== false,
});

const statusBadge = (t) => {
  if (!t.isCustom) return { label: "Default", scheme: "gray" };
  return t.isActive ? { label: "Custom", scheme: "blue" } : { label: "Off", scheme: "orange" };
};

const EmailTemplateTab = () => {
  const notify = useNotify();
  const subjectRef = useRef(null);

  const [templates, setTemplates] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [activeKey, setActiveKey] = useState(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);

  const [meta, setMeta] = useState(null); // label, description, variables, isCustom
  const [draft, setDraft] = useState(null);
  const [saved, setSaved] = useState(null);
  const [editorVersion, setEditorVersion] = useState(0); // bump => editors remount with new content

  const [mode, setMode] = useState("edit"); // "edit" | "preview"
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewSubject, setPreviewSubject] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [testTo, setTestTo] = useState("");
  const [sendingTest, setSendingTest] = useState(false);
  const [confirm, setConfirm] = useState({ type: null, key: null }); // "reset" | "switch"

  const isDirty = useMemo(
    () => Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved)),
    [draft, saved],
  );

  const showError = useCallback(
    (title, error) =>
      notify({ title, description: error?.message || "Something went wrong", status: "error", isClosable: true }),
    [notify],
  );

  const applyTemplate = useCallback((data) => {
    const next = pickDraft(data);
    setMeta({
      key: data.key,
      label: data.label,
      description: data.description,
      variables: data.variables || [],
      isCustom: Boolean(data.isCustom),
    });
    setDraft(next);
    setSaved(next);
    setEditorVersion((v) => v + 1);
    setMode("edit");
    setPreviewHtml("");
  }, []);

  const loadTemplate = useCallback(
    async (key) => {
      setLoadingTemplate(true);
      try {
        const res = await fetchEmailTemplate(key);
        applyTemplate(res?.data);
        setActiveKey(key);
      } catch (error) {
        showError("Failed to load template", error);
      } finally {
        setLoadingTemplate(false);
      }
    },
    [applyTemplate, showError],
  );

  const refreshList = useCallback(async () => {
    const res = await fetchEmailTemplates();
    const list = Array.isArray(res?.data) ? res.data : [];
    setTemplates(list);
    return list;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const list = await refreshList();
        if (list.length) await loadTemplate(list[0].key);
      } catch (error) {
        showError("Failed to load email templates", error);
      } finally {
        setListLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setField = (field, value) => setDraft((d) => ({ ...d, [field]: value }));

  // ── template switching (warn if there are unsaved edits) ───────────────────
  const handleSelect = (key) => {
    if (key === activeKey) return;
    if (isDirty) setConfirm({ type: "switch", key });
    else loadTemplate(key);
  };

  // ── subject variable insertion at the cursor ───────────────────────────────
  const insertSubjectVariable = (name) => {
    const token = `{{${name}}}`;
    const el = subjectRef.current;
    const current = draft.subject;
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? start;
    setField("subject", current.slice(0, start) + token + current.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  // ── actions ────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveEmailTemplate(activeKey, draft);
      applyTemplate(res?.data); // server returns the sanitised version
      await refreshList();
      notify({ title: "Template saved", status: "success", isClosable: true });
    } catch (error) {
      showError("Failed to save template", error);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      const res = await resetEmailTemplate(activeKey);
      applyTemplate(res?.data);
      await refreshList();
      notify({ title: "Template reset to default", status: "success", isClosable: true });
    } catch (error) {
      showError("Failed to reset template", error);
    } finally {
      setResetting(false);
      setConfirm({ type: null, key: null });
    }
  };

  const showPreview = async () => {
    setMode("preview");
    setPreviewLoading(true);
    try {
      const res = await previewEmailTemplate(activeKey, draft);
      setPreviewHtml(res?.data?.html || "");
      setPreviewSubject(res?.data?.subject || "");
    } catch (error) {
      showError("Failed to build preview", error);
      setMode("edit");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSendTest = async () => {
    const to = testTo.trim();
    if (!to) {
      notify({ title: "Enter a recipient for the test email", status: "warning", isClosable: true });
      return;
    }
    setSendingTest(true);
    try {
      await sendEmailTemplateTest(activeKey, { to, ...draft });
      notify({ title: "Test email sent", description: "Sample data was used for all variables.", status: "success", isClosable: true });
    } catch (error) {
      showError("Failed to send test email", error);
    } finally {
      setSendingTest(false);
    }
  };

  // ── render ─────────────────────────────────────────────────────────────────
  if (listLoading) {
    return (
      <Box py={20} textAlign="center">
        <Spinner size="md" color="blue.400" thickness="2px" />
      </Box>
    );
  }

  return (
    <>
      <Grid templateColumns={{ base: "1fr", lg: "250px minmax(0, 1fr)" }} gap={4} alignItems="start">
        {/* ── Template list ── */}
        <Card {...CARD_PROPS}>
          <CardBody px={3} py={4}>
            <Box px={2}>
              <SectionHeader>Templates</SectionHeader>
            </Box>
            <VStack align="stretch" spacing={1}>
              {templates.map((t) => {
                const badge = statusBadge(t);
                const isActive = t.key === activeKey;
                return (
                  <Flex
                    key={t.key}
                    as="button"
                    type="button"
                    onClick={() => handleSelect(t.key)}
                    justify="space-between"
                    align="center"
                    gap={2}
                    px={3}
                    py={2.5}
                    borderRadius="8px"
                    textAlign="left"
                    bg={isActive ? "blue.50" : "transparent"}
                    borderWidth="0.5px"
                    borderColor={isActive ? "blue.200" : "transparent"}
                    _hover={{ bg: isActive ? "blue.50" : "gray.50" }}
                  >
                    <Text fontSize="13px" fontWeight={isActive ? 600 : 500} color="gray.700">
                      {t.label}
                    </Text>
                    <Badge colorScheme={badge.scheme} variant="subtle" borderRadius="full" px={2} fontSize="10px" textTransform="none">
                      {badge.label}
                    </Badge>
                  </Flex>
                );
              })}
            </VStack>
          </CardBody>
        </Card>

        {/* ── Editor ── */}
        <Card {...CARD_PROPS}>
          <CardBody px={5} py={5}>
            {!draft || loadingTemplate ? (
              <Box py={16} textAlign="center">
                <Spinner size="md" color="blue.400" thickness="2px" />
              </Box>
            ) : (
              <VStack align="stretch" spacing={5}>
                <Flex justify="space-between" align="flex-start" gap={3} wrap="wrap">
                  <Box>
                    <Text fontSize="16px" fontWeight={600} color="gray.800">
                      {meta.label}
                    </Text>
                    <Text fontSize="13px" color="gray.500">
                      {meta.description}
                    </Text>
                  </Box>
                  <HStack spacing={4}>
                    <ButtonGroup size="sm" isAttached variant="outline">
                      <Button leftIcon={<FiEdit3 />} onClick={() => setMode("edit")} bg={mode === "edit" ? "blue.50" : "white"} color={mode === "edit" ? "blue.700" : "gray.600"}>
                        Edit
                      </Button>
                      <Button leftIcon={<FiEye />} onClick={showPreview} bg={mode === "preview" ? "blue.50" : "white"} color={mode === "preview" ? "blue.700" : "gray.600"}>
                        Preview
                      </Button>
                    </ButtonGroup>
                    <FormControl display="flex" alignItems="center" w="auto">
                      <FormLabel htmlFor="tpl-active" mb={0} mr={2} fontSize="13px" color="gray.600">
                        Use custom template
                      </FormLabel>
                      <Switch id="tpl-active" size="sm" colorScheme="blue" isChecked={draft.isActive} onChange={(e) => setField("isActive", e.target.checked)} />
                    </FormControl>
                  </HStack>
                </Flex>

                {!draft.isActive && (
                  <Box bg="orange.50" borderWidth="0.5px" borderColor="orange.200" borderRadius="8px" px={3} py={2}>
                    <Text fontSize="12px" color="orange.800">
                      Custom template is switched off. Emails keep using the built-in design until you turn it on and save.
                    </Text>
                  </Box>
                )}

                {mode === "edit" ? (
                  <>
                    <Box>
                      <Flex justify="space-between" align="center" mb={1} gap={2} wrap="wrap">
                        <Text {...FORM_LABEL_PROPS} mb={0}>
                          Subject
                        </Text>
                        <VariableMenu variables={meta.variables.filter((v) => !v.html)} onInsert={insertSubjectVariable} size="xs" />
                      </Flex>
                      <Input {...INPUT_PROPS} ref={subjectRef} value={draft.subject} maxLength={300} onChange={(e) => setField("subject", e.target.value)} />
                    </Box>

                    <Box>
                      <Text {...FORM_LABEL_PROPS}>Email body</Text>
                      <RichTextEditor
                        key={`body-${activeKey}-${editorVersion}`}
                        label="Email body"
                        value={draft.bodyHtml}
                        onChange={(html) => setField("bodyHtml", html)}
                        variables={meta.variables}
                        minHeight="260px"
                      />
                    </Box>

                    <Box>
                      <Text {...FORM_LABEL_PROPS}>Footer / signature</Text>
                      <RichTextEditor
                        key={`footer-${activeKey}-${editorVersion}`}
                        label="Email footer"
                        value={draft.footerHtml}
                        onChange={(html) => setField("footerHtml", html)}
                        variables={meta.variables}
                        minHeight="120px"
                      />
                    </Box>

                    <Box>
                      <Text {...FORM_LABEL_PROPS}>Variables available in this template</Text>
                      <Wrap spacing={2}>
                        {meta.variables.map((v) => (
                          <WrapItem key={v.name}>
                            <Badge title={v.description} fontFamily="mono" fontSize="11px" textTransform="none" colorScheme="gray" variant="subtle" px={2} borderRadius="md">
                              {`{{${v.name}}}`}
                            </Badge>
                          </WrapItem>
                        ))}
                      </Wrap>
                      <Text fontSize="11px" color="gray.500" mt={2}>
                        Values are filled in automatically when the email is sent. HTML source edits are sanitised on save: scripts and unsupported tags are removed.
                      </Text>
                    </Box>
                  </>
                ) : (
                  <Box>
                    {previewLoading ? (
                      <Box py={16} textAlign="center">
                        <Spinner size="md" color="blue.400" thickness="2px" />
                      </Box>
                    ) : (
                      <>
                        <Text fontSize="12px" color="gray.500">
                          Subject
                        </Text>
                        <Text fontSize="14px" fontWeight={600} color="gray.800" mb={3}>
                          {previewSubject}
                        </Text>
                        {/* sandbox="" => no scripts, no same-origin access */}
                        <Box as="iframe" title="Email preview" sandbox="" srcDoc={previewHtml} w="100%" h="560px" borderWidth="0.5px" borderColor="gray.300" borderRadius="8px" bg="white" />
                        <Text fontSize="11px" color="gray.500" mt={2}>
                          Preview uses sample data. Real emails fill in the actual invoice / dispute / statement values.
                        </Text>
                      </>
                    )}
                  </Box>
                )}

                {/* ── Actions ── */}
                <Flex justify="space-between" align="center" gap={3} wrap="wrap" pt={1} borderTopWidth="0.5px" borderColor="gray.100">
                  <HStack spacing={2} pt={3}>
                    <Input {...INPUT_PROPS} w="240px" type="email" placeholder="test recipient email" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
                    <ActionButton color="purple" leftIcon={<FiSend />} onClick={handleSendTest} loading={sendingTest} loadingText="Sending..." disabled={sendingTest}>
                      Send test
                    </ActionButton>
                  </HStack>
                  <HStack spacing={2} pt={3}>
                    <Button
                      size="sm"
                      variant="outline"
                      colorScheme="red"
                      borderRadius="8px"
                      leftIcon={<FiRotateCcw />}
                      onClick={() => setConfirm({ type: "reset", key: null })}
                      isDisabled={!meta.isCustom || resetting}
                    >
                      Reset to default
                    </Button>
                    <ActionButton color="blue" leftIcon={<FiSave />} onClick={handleSave} loading={saving} loadingText="Saving..." disabled={saving || !isDirty}>
                      Save template
                    </ActionButton>
                  </HStack>
                </Flex>
              </VStack>
            )}
          </CardBody>
        </Card>
      </Grid>

      <ConfirmDialog
        isOpen={confirm.type === "reset"}
        onClose={() => !resetting && setConfirm({ type: null, key: null })}
        onConfirm={handleReset}
        isLoading={resetting}
        type="warning"
        title={`Reset "${meta?.label || ""}" template?`}
        message="Your custom subject, body and footer will be deleted and emails will use the built-in design again."
        confirmText="Reset"
        warningNote="This cannot be undone."
      />

      <ConfirmDialog
        isOpen={confirm.type === "switch"}
        onClose={() => setConfirm({ type: null, key: null })}
        onConfirm={() => {
          const key = confirm.key;
          setConfirm({ type: null, key: null });
          loadTemplate(key);
        }}
        type="warning"
        title="Discard unsaved changes?"
        message="You have unsaved edits in this template. Switching will discard them."
        confirmText="Discard & switch"
        showWarningNote={false}
      />
    </>
  );
};

export default EmailTemplateTab;