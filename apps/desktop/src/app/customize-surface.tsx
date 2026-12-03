import type { Dispatch, SetStateAction } from "react";
import type { DesktopAppState, WorkspaceRecord } from "../../contracts/desktop-state";
import { CustomizePage, type CustomizeTab } from "../features/extensions/customize-page";
import { SettingsSelect } from "../features/settings/settings-controls";
import { useTranslation } from "../i18n";
import { updateSnapshot } from "./desktop-app-state";

interface CustomizeSurfaceProps {
  readonly api: NonNullable<typeof window.thetaApp>;
  readonly snapshot: DesktopAppState;
  readonly setSnapshot: Dispatch<SetStateAction<DesktopAppState | null>>;
  readonly tab: CustomizeTab;
  readonly rootWorkspaceOptions: readonly WorkspaceRecord[];
  readonly skillsWorkspaceId: string;
  readonly onSelectSkillsWorkspace: (workspaceId: string) => void;
  readonly extensionsWorkspaceId: string;
  readonly onSelectExtensionsWorkspace: (workspaceId: string) => void;
  /** The Skills and Extensions tabs are separate app views. */
  readonly onSelectTab: (tab: CustomizeTab) => void;
  readonly onTrySkill: (command: string) => void;
}

/**
 * The Customizations page in the main pane, beside the primary sidebar. It owns the
 * Skills and Extensions handlers so the Settings shell does not need them.
 */
export function CustomizeSurface({
  api,
  snapshot,
  setSnapshot,
  tab,
  rootWorkspaceOptions,
  skillsWorkspaceId,
  onSelectSkillsWorkspace,
  extensionsWorkspaceId,
  onSelectExtensionsWorkspace,
  onSelectTab,
  onTrySkill,
}: CustomizeSurfaceProps) {
  const { t } = useTranslation();

  const skillsWorkspace = skillsWorkspaceId
    ? rootWorkspaceOptions.find((workspace) => workspace.id === skillsWorkspaceId)
    : undefined;
  const extensionsWorkspace = extensionsWorkspaceId
    ? rootWorkspaceOptions.find((workspace) => workspace.id === extensionsWorkspaceId)
    : undefined;
  const skillsRuntime = skillsWorkspace
    ? snapshot.runtimeByWorkspace[skillsWorkspace.id]
    : undefined;
  const extensionsRuntime = extensionsWorkspace
    ? snapshot.runtimeByWorkspace[extensionsWorkspace.id]
    : undefined;
  const extensionsCommandCompatibility = extensionsWorkspace
    ? (snapshot.extensionCommandCompatibilityByWorkspace[extensionsWorkspace.id] ?? [])
    : [];
  const workspace = tab === "extensions" ? extensionsWorkspace : skillsWorkspace;
  const selectWorkspace =
    tab === "extensions" ? onSelectExtensionsWorkspace : onSelectSkillsWorkspace;

  const handleToggleSkill = (filePath: string, enabled: boolean) => {
    if (!skillsWorkspace) {
      return;
    }
    void updateSnapshot(setSnapshot, () =>
      api.setSkillEnabled(skillsWorkspace.id, filePath, enabled),
    ).catch((error: unknown) => {
      console.error("[renderer] setSkillEnabled failed", error);
    });
  };

  const handleOpenSkillFolder = (filePath: string) => {
    if (!skillsWorkspace) {
      return;
    }
    void api.openSkillInFinder(skillsWorkspace.id, filePath).catch((error: unknown) => {
      console.error("[renderer] openSkillInFinder failed", error);
    });
  };

  const handleToggleExtension = (filePath: string, enabled: boolean) => {
    if (!extensionsWorkspace) {
      return;
    }
    void updateSnapshot(setSnapshot, () =>
      api.setExtensionEnabled(extensionsWorkspace.id, filePath, enabled),
    ).catch((error: unknown) => {
      console.error("[renderer] setExtensionEnabled failed", error);
    });
  };

  const handleOpenExtensionFolder = (filePath: string) => {
    if (!extensionsWorkspace) {
      return;
    }
    void api.openExtensionInFinder(extensionsWorkspace.id, filePath).catch((error: unknown) => {
      console.error("[renderer] openExtensionInFinder failed", error);
    });
  };

  return (
    <CustomizePage
      commandCompatibility={extensionsCommandCompatibility}
      extensionsRuntime={extensionsRuntime}
      skillsRuntime={skillsRuntime}
      tab={tab}
      workspace={workspace}
      workspacePicker={
        rootWorkspaceOptions.length > 0 ? (
          <SettingsSelect
            label={t("settings.workspace.label")}
            options={rootWorkspaceOptions.map((option) => ({
              value: option.id,
              label: option.name,
            }))}
            value={workspace?.id}
            onChange={selectWorkspace}
          />
        ) : null
      }
      onOpenExtensionFolder={handleOpenExtensionFolder}
      onOpenSkillFolder={handleOpenSkillFolder}
      onRefresh={() => {
        if (!workspace) return;
        void updateSnapshot(setSnapshot, () => api.refreshRuntime(workspace.id)).catch(
          (error: unknown) => {
            console.error("[renderer] refreshRuntime failed", error);
          },
        );
      }}
      onSelectTab={onSelectTab}
      onToggleExtension={handleToggleExtension}
      onToggleSkill={handleToggleSkill}
      onTryCommand={onTrySkill}
    />
  );
}
