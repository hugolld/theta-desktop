import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { RuntimeSnapshot } from "@theta-desktop/session-driver/runtime-types";
import type { DesktopAppState, WorkspaceRecord } from "../../contracts/desktop-state";
import { updateSnapshot } from "./desktop-app-state";
import { getEffectiveModelRuntime } from "../features/settings/model-settings";
import {
  type CustomProviderConfig,
  type DesktopNotificationPermissionStatus,
} from "../../contracts/ipc";
import { SettingsView, type SettingsSection } from "../features/settings/settings-view";
import { SETTINGS_SECTIONS, settingsNavItems } from "../features/settings/settings-sections";
import { SettingsSelect } from "../features/settings/settings-controls";
import type { McpSettingsActions } from "../features/settings/settings-mcp-section";
import { useTranslation } from "../i18n";
import { SecondarySurface } from "./secondary-surface";

interface SecondarySurfacesProps {
  readonly api: NonNullable<typeof window.thetaApp>;
  readonly snapshot: DesktopAppState;
  readonly setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>;
  readonly rootWorkspaceOptions: readonly WorkspaceRecord[];
  readonly settingsSection: SettingsSection;
  readonly onSelectSettingsSection: (section: SettingsSection) => void;
  readonly settingsWorkspaceId: string;
  readonly onSelectSettingsWorkspace: (workspaceId: string) => void;
  readonly onBack: () => void;
}

/** The Settings shell, which replaces the whole window until the user goes back. */
export function SecondarySurfaces({
  api,
  snapshot,
  setSnapshot,
  rootWorkspaceOptions,
  settingsSection,
  onSelectSettingsSection,
  settingsWorkspaceId,
  onSelectSettingsWorkspace,
  onBack,
}: SecondarySurfacesProps) {
  const { t } = useTranslation();
  // Rebuilt only when the locale changes, so the nav list keeps a stable identity.
  const navItems = useMemo(() => settingsNavItems(t), [t]);
  const [notificationPermissionStatus, setNotificationPermissionStatus] =
    useState<DesktopNotificationPermissionStatus>("unknown");
  const [notificationPermissionPending, setNotificationPermissionPending] = useState(false);

  const settingsWorkspace = settingsWorkspaceId
    ? rootWorkspaceOptions.find((workspace) => workspace.id === settingsWorkspaceId)
    : undefined;
  const settingsRuntime = settingsWorkspace
    ? snapshot.runtimeByWorkspace[settingsWorkspace.id]
    : undefined;
  const settingsModelRuntime = getEffectiveModelRuntime(snapshot, settingsWorkspace);

  useEffect(() => {
    const piApi = window.thetaApp;
    if (!piApi?.onNotificationPermissionStatusChanged) {
      return;
    }
    return piApi.onNotificationPermissionStatusChanged((status) => {
      setNotificationPermissionStatus(status);
    });
  }, []);

  const refreshNotificationPermissionStatus = useCallback(() => {
    if (!api.getNotificationPermissionStatus) {
      return Promise.resolve("unknown" as DesktopNotificationPermissionStatus);
    }
    return api.getNotificationPermissionStatus().then((status) => {
      setNotificationPermissionStatus(status);
      return status;
    });
  }, [api]);

  useEffect(() => {
    if (settingsSection !== "notifications") {
      return;
    }
    void refreshNotificationPermissionStatus().catch((error: unknown) => {
      console.error("[renderer] refreshNotificationPermissionStatus failed", error);
    });
  }, [refreshNotificationPermissionStatus, settingsSection]);

  const handleSetDefaultModel = (provider: string, modelId: string) => {
    if (!settingsWorkspace) {
      return;
    }
    void updateSnapshot(setSnapshot, () =>
      api.setDefaultModel(settingsWorkspace.id, provider, modelId),
    ).catch((error: unknown) => {
      console.error("[renderer] setDefaultModel failed", error);
    });
  };

  const handleSetThinkingLevel = (
    thinkingLevel: RuntimeSnapshot["settings"]["defaultThinkingLevel"],
  ) => {
    if (!settingsWorkspace) {
      return;
    }
    void updateSnapshot(setSnapshot, () =>
      api.setDefaultThinkingLevel(settingsWorkspace.id, thinkingLevel),
    ).catch((error: unknown) => {
      console.error("[renderer] setDefaultThinkingLevel failed", error);
    });
  };

  const handleToggleSkillCommands = (enabled: boolean) => {
    if (!settingsWorkspace) {
      return;
    }
    void updateSnapshot(setSnapshot, () =>
      api.setEnableSkillCommands(settingsWorkspace.id, enabled),
    ).catch((error: unknown) => {
      console.error("[renderer] setEnableSkillCommands failed", error);
    });
  };

  const handleSetScopedModelPatterns = (patterns: readonly string[]) => {
    if (!settingsWorkspace) {
      return;
    }
    void updateSnapshot(setSnapshot, () =>
      api.setScopedModelPatterns(settingsWorkspace.id, patterns),
    ).catch((error: unknown) => {
      console.error("[renderer] setScopedModelPatterns failed", error);
    });
  };

  const handleSetModelSettingsScopeMode = (mode: "app-global" | "per-repo") => {
    void updateSnapshot(setSnapshot, () => api.setModelSettingsScopeMode(mode)).catch(
      (error: unknown) => {
        console.error("[renderer] setModelSettingsScopeMode failed", error);
      },
    );
  };

  const handleLoginProvider = (providerId: string) => {
    if (!settingsWorkspace) {
      return;
    }
    void updateSnapshot(setSnapshot, () =>
      api.loginProvider(settingsWorkspace.id, providerId),
    ).catch((error: unknown) => {
      console.error("[renderer] loginProvider failed", error);
    });
  };

  const handleLogoutProvider = (providerId: string) => {
    if (!settingsWorkspace) {
      return;
    }
    void updateSnapshot(setSnapshot, () =>
      api.logoutProvider(settingsWorkspace.id, providerId),
    ).catch((error: unknown) => {
      console.error("[renderer] logoutProvider failed", error);
    });
  };

  const handleSetProviderApiKey = async (
    providerId: string,
    apiKey: string,
  ): Promise<string | undefined> => {
    if (!settingsWorkspace) {
      return t("settings.selectWorkspaceFirst");
    }
    const state = await updateSnapshot(setSnapshot, () =>
      api.setProviderApiKey(settingsWorkspace.id, providerId, apiKey),
    );
    return state.lastError;
  };

  const handleRemoveProviderApiKey = async (providerId: string): Promise<string | undefined> => {
    if (!settingsWorkspace) {
      return t("settings.selectWorkspaceFirst");
    }
    const state = await updateSnapshot(setSnapshot, () =>
      api.logoutProvider(settingsWorkspace.id, providerId),
    );
    return state.lastError;
  };

  const handleSaveCustomProvider = async (
    config: CustomProviderConfig,
  ): Promise<string | undefined> => {
    if (!settingsWorkspace) {
      return t("settings.selectWorkspaceFirst");
    }
    const state = await updateSnapshot(setSnapshot, () =>
      api.setCustomProvider(settingsWorkspace.id, config),
    );
    return state.lastError;
  };

  const handleDeleteCustomProvider = async (providerId: string): Promise<string | undefined> => {
    if (!settingsWorkspace) {
      return t("settings.selectWorkspaceFirst");
    }
    const state = await updateSnapshot(setSnapshot, () =>
      api.deleteCustomProvider(settingsWorkspace.id, providerId),
    );
    return state.lastError;
  };

  const updateSettingsWorkspace = async (
    update: (workspaceId: string) => Promise<DesktopAppState>,
  ): Promise<string | undefined> => {
    if (!settingsWorkspace) {
      return t("settings.selectWorkspaceFirst");
    }
    const state = await updateSnapshot(setSnapshot, () => update(settingsWorkspace.id));
    return state.lastError;
  };

  const mcpActions: McpSettingsActions = {
    onAddServer: (server) =>
      updateSettingsWorkspace((workspaceId) => api.addMcpServer(workspaceId, server)),
    onRemoveServer: (name) =>
      updateSettingsWorkspace((workspaceId) => api.removeMcpServer(workspaceId, name)),
    onSetServerEnabled: (scope, name, enabled) =>
      updateSettingsWorkspace((workspaceId) =>
        api.setMcpServerEnabled(workspaceId, scope, name, enabled),
      ),
    onSetCodemodeAlwaysOn: (alwaysOn) =>
      updateSettingsWorkspace((workspaceId) => api.setCodemodeAlwaysOn(workspaceId, alwaysOn)),
  };

  const handleSetThemeMode = (mode: "system" | "light" | "dark") => {
    void updateSnapshot(setSnapshot, () => api.setThemeMode(mode)).catch((error: unknown) => {
      console.error("[renderer] setThemeMode failed", error);
    });
  };

  const handleSetThemePresetId = (presetId: DesktopAppState["themePresetId"]) => {
    void updateSnapshot(setSnapshot, () => api.setThemePresetId(presetId)).catch(
      (error: unknown) => {
        console.error("[renderer] setThemePresetId failed", error);
      },
    );
  };

  const handleSetNotificationPreferences = (
    preferences: Partial<DesktopAppState["notificationPreferences"]>,
  ) => {
    void updateSnapshot(setSnapshot, () => api.setNotificationPreferences(preferences)).catch(
      (error: unknown) => {
        console.error("[renderer] setNotificationPreferences failed", error);
      },
    );
  };

  const handleSetIntegratedTerminalShell = (shellPath: string) => {
    void updateSnapshot(setSnapshot, () => api.setIntegratedTerminalShell(shellPath)).catch(
      (error: unknown) => {
        console.error("[renderer] setIntegratedTerminalShell failed", error);
      },
    );
  };

  const handleRequestNotificationPermission = () => {
    if (!api.requestNotificationPermission) {
      return;
    }
    setNotificationPermissionPending(true);
    void api
      .requestNotificationPermission()
      .then((status) => {
        setNotificationPermissionStatus(status);
      })
      .finally(() => {
        setNotificationPermissionPending(false);
      })
      .catch((error: unknown) => {
        console.error("[renderer] api failed", error);
      });
  };

  const handleOpenSystemNotificationSettings = () => {
    if (!api.openSystemNotificationSettings) {
      return;
    }
    setNotificationPermissionPending(true);
    void api
      .openSystemNotificationSettings()
      .finally(() => {
        setNotificationPermissionPending(false);
      })
      .catch((error: unknown) => {
        console.error("[renderer] openSystemNotificationSettings failed", error);
      });
  };

  const workspacePicker = (
    value: WorkspaceRecord | undefined,
    onChange: (workspaceId: string) => void,
  ) =>
    rootWorkspaceOptions.length > 0 ? (
      <SettingsSelect
        label={t("settings.workspace.label")}
        options={rootWorkspaceOptions.map((workspace) => ({
          value: workspace.id,
          label: workspace.name,
        }))}
        value={value?.id}
        onChange={onChange}
      />
    ) : null;

  return (
    <SecondarySurface
      activeNavId={settingsSection}
      navItems={navItems}
      onBack={onBack}
      onSelectNav={(id) => {
        const section = SETTINGS_SECTIONS.find((definition) => definition.id === id);
        if (section) onSelectSettingsSection(section.id);
      }}
      testId="settings-surface"
      title={t("settings.title")}
    >
      <SettingsView
        workspace={settingsWorkspace}
        runtime={
          // Providers reads the default model to flag its provider, so it needs the same
          // effective model settings as the Models page.
          settingsSection === "models" || settingsSection === "providers"
            ? settingsModelRuntime
            : settingsRuntime
        }
        platform={api.platform}
        headerAccessory={
          settingsSection === "providers" ||
          settingsSection === "mcp" ||
          (settingsSection === "models" && snapshot.modelSettingsScopeMode === "per-repo")
            ? workspacePicker(settingsWorkspace, onSelectSettingsWorkspace)
            : undefined
        }
        section={settingsSection}
        notificationPreferences={snapshot.notificationPreferences}
        notificationPermissionStatus={notificationPermissionStatus}
        notificationPermissionPending={notificationPermissionPending}
        modelSettingsScopeMode={snapshot.modelSettingsScopeMode}
        integratedTerminalShell={snapshot.integratedTerminalShell}
        themeMode={snapshot.themeMode}
        themePresetId={snapshot.themePresetId}
        enableTransparency={snapshot.enableTransparency}
        onLoginProvider={handleLoginProvider}
        onSelectSection={onSelectSettingsSection}
        onLogoutProvider={handleLogoutProvider}
        onSetProviderApiKey={handleSetProviderApiKey}
        onRemoveProviderApiKey={handleRemoveProviderApiKey}
        onSaveCustomProvider={handleSaveCustomProvider}
        onDeleteCustomProvider={handleDeleteCustomProvider}
        onSetModelSettingsScopeMode={handleSetModelSettingsScopeMode}
        onSetDefaultModel={handleSetDefaultModel}
        onSetNotificationPreferences={handleSetNotificationPreferences}
        onSetIntegratedTerminalShell={handleSetIntegratedTerminalShell}
        onRequestNotificationPermission={handleRequestNotificationPermission}
        onOpenSystemNotificationSettings={handleOpenSystemNotificationSettings}
        onSetScopedModelPatterns={handleSetScopedModelPatterns}
        onSetThemeMode={handleSetThemeMode}
        onSetThemePresetId={handleSetThemePresetId}
        onSetThinkingLevel={handleSetThinkingLevel}
        onToggleSkillCommands={handleToggleSkillCommands}
        mcpActions={mcpActions}
        onSetEnableTransparency={(enabled) => {
          void updateSnapshot(setSnapshot, () => api.setEnableTransparency(enabled)).catch(
            (error: unknown) => {
              console.error("[renderer] setEnableTransparency failed", error);
            },
          );
        }}
      />
    </SecondarySurface>
  );
}
