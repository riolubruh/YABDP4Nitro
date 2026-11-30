import { BetterDiscord } from "@shared/*";
import { wpGet, wpWait } from "../../global/webpack";
import SettingsStore from "../../global/stores/SettingsStore.ts";
import { applySavedClientTheme } from "./clientThemes.tsx";
const { React, Components } = BetterDiscord;

const CustomClientThemePanelState = BetterDiscord.Webpack.getMangled(
	BetterDiscord.Webpack.Filters.bySource("CLIENT_THEMES_EDITOR", "activePanel", "SHARE_MESSAGE"),
	{
		state: (x) => x?.setState,
	}
);

const CustomUserThemeState = BetterDiscord.Webpack.getMangled(
	BetterDiscord.Webpack.Filters.bySource(
		"setColors",
		"setChassisMixAmount",
		"setGradientAngle",
		"setAll",
		"colors:[],"
	),
	{
		state: (x) => x?.setState,
	}
);

function persistAndApplyCustomTheme() {
	try {
		const state = CustomUserThemeState?.state?.getState?.();
		if (state) {
			SettingsStore.set("customUserThemeSettings", {
				custom: {
					colors: state.colors,
					baseMix: state.chassisMixAmount ?? state.baseMix,
					gradientAngle: state.gradientAngle,
					gradientColorStops: state.gradientColorStops,
				},
				theme: SettingsStore.get("customUserThemeSettings")?.theme ?? "dark",
			});
			SettingsStore.set("lastGradientSettingStore", -1);
		}
	} catch {
		/* ignore */
	}
	applySavedClientTheme();
}

export default {
	name: "customClientThemes",
	description: "Adds an apply button to the custom client theme panel.",
	waitFor: [BetterDiscord.Webpack.Filters.byKeys("openUserSettings")],
	apply(finale: any, patcher: any) {
		wpWait(
			BetterDiscord.Webpack.Filters.bySource(
				"onSaveTheme",
				"CUSTOM_THEMES_EDITOR",
				"CUSTOM_THEME_COACHMARK"
			)
		).then((mod) => {
			patcher.after(mod, "default", (_, [args], ret) => {
				const clientThemesEnabled = SettingsStore.get("clientThemes");
				if (!clientThemesEnabled) return;

				const ShareThemeButton = wpGet(
					BetterDiscord.Webpack.Filters.bySource(`PREMIUM_WISHLIST_CUSTOM_THEMES_EDITOR}`),
					{
						declaration: BetterDiscord.Webpack.Filters.byStrings(
							"CustomThemesShareModalWrapper"
						),
						raw: true,
					}
				);

				const onSaveTheme = BetterDiscord.Utils.findInTree(ret, (x) => x?.onSaveTheme);

				ret.props.children[1] = (
					<div
						style={{
							display: "flex",
							gap: "10px",
							padding: "16px 15px",
							borderTop: "1px solid var(--border-subtle)",
						}}
					>
						{ShareThemeButton ? <ShareThemeButton /> : null}
						<Components.Button
							onClick={(e) => {
								CustomClientThemePanelState.state.setState(
									CustomClientThemePanelState.state.getInitialState()
								);
								finale.modules[0].openUserSettings("appearance_panel");
							}}
							style={{
								backgroundColor: "var(--control-secondary-background-default)",
							}}
						>
							<Components.Text
								style={{
									fontSize: "16px",
									fontWeight: "500",
								}}
							>
								Back
							</Components.Text>
						</Components.Button>
						<Components.Button
							onClick={(e) => {
								try {
									onSaveTheme?.onSaveTheme?.(e);
								} catch {
									/* Discord may throw without Nitro; we still persist locally */
								}
								persistAndApplyCustomTheme();
							}}
						>
							<Components.Text
								style={{
									fontSize: "16px",
									fontWeight: "500",
								}}
							>
								Apply
							</Components.Text>
						</Components.Button>
					</div>
				);
			});
		});
	},
};
