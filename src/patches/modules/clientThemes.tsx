import { BetterDiscord } from "@shared/*";
import SettingsStore from "../../global/stores/SettingsStore.ts";
import { GlobalModules } from "@global/*";

const { UserStore } = BetterDiscord.Webpack.Stores;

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

const ThemeEnum = {
	DARK: "dark",
	LIGHT: "light",
	MIDNIGHT: "midnight",
	DARKER: "darker",
} as const;

const ThemeProto = {
	UNSET: 0,
	DARK: 1,
	LIGHT: 2,
	DARKER: 3,
	MIDNIGHT: 4,
} as const;

const ThemeStringToProto: Record<string, number> = {
	dark: ThemeProto.DARK,
	light: ThemeProto.LIGHT,
	darker: ThemeProto.DARKER,
	midnight: ThemeProto.MIDNIGHT,
};

const ThemeProtoToString: Record<number, string> = {
	[ThemeProto.DARK]: ThemeEnum.DARK,
	[ThemeProto.LIGHT]: ThemeEnum.LIGHT,
	[ThemeProto.DARKER]: ThemeEnum.DARKER,
	[ThemeProto.MIDNIGHT]: ThemeEnum.MIDNIGHT,
};

let originalIsPreviewGetter: (() => boolean) | null = null;

function searchProtoClassField(localName: string, protoClass: any) {
	const field = protoClass?.fields?.find((f: any) => f.localName === localName);
	if (!field) return;
	const fieldGetter = Object.values(field).find((value) => typeof value === "function") as any;
	return fieldGetter?.();
}

function getPreloadedUserSettingsActionCreators() {
	return BetterDiscord.Webpack.getModule(
		(m: any) => m?.ProtoClass?.typeName?.endsWith?.(".PreloadedUserSettings")
	);
}

function getBinaryReadOptions() {
	return (
		BetterDiscord.Webpack.getByKeys?.("readerFactory") ??
		BetterDiscord.Webpack.getModule(BetterDiscord.Webpack.Filters.byKeys("readerFactory"))
	);
}

function getUserSettingsProtoStore() {
	return (
		BetterDiscord.Webpack.Stores?.UserSettingsProtoStore ??
		BetterDiscord.Webpack.getStore?.("UserSettingsProtoStore") ??
		BetterDiscord.Webpack.getModule(
			BetterDiscord.Webpack.Filters.byStoreName("UserSettingsProtoStore")
		)
	);
}

function getClientThemesBackgroundStore() {
	return (
		BetterDiscord.Webpack.Stores?.ClientThemesBackgroundStore ??
		BetterDiscord.Webpack.getStore?.("ClientThemesBackgroundStore") ??
		BetterDiscord.Webpack.getModule(
			BetterDiscord.Webpack.Filters.byStoreName("ClientThemesBackgroundStore")
		)
	);
}

function getAppearanceCreators() {
	const Preloaded = getPreloadedUserSettingsActionCreators();
	if (!Preloaded?.ProtoClass) return null;
	const Appearance = searchProtoClassField("appearance", Preloaded.ProtoClass);
	const ClientTheme = Appearance ? searchProtoClassField("clientThemeSettings", Appearance) : null;
	return { Preloaded, Appearance, ClientTheme };
}

function normalizeThemeToProto(theme: any): number {
	if (typeof theme === "number" && theme in ThemeProtoToString) return theme;
	if (typeof theme === "string" && theme in ThemeStringToProto) return ThemeStringToProto[theme];
	return ThemeProto.DARK;
}

function normalizeThemeToString(theme: any): string {
	if (typeof theme === "string" && Object.values(ThemeEnum).includes(theme as any)) return theme;
	if (typeof theme === "number" && theme in ThemeProtoToString) return ThemeProtoToString[theme];
	return ThemeEnum.DARK;
}

function buildClientThemeSettings(ClientTheme: any, gradientPresetId: number, custom: any) {
	if (custom) {
		return ClientTheme.create({
			customUserThemeSettings: {
				colors: custom.colors,
				gradientAngle: custom.gradientAngle,
				baseMix: custom.baseMix ?? custom.chassisMixAmount,
				gradientColorStops: custom.gradientColorStops,
			},
		});
	}
	if (gradientPresetId >= 0) {
		return ClientTheme.create({
			backgroundGradientPresetId: {
				value: gradientPresetId,
			},
		});
	}
	return undefined;
}

export function applyLocalProtoTheme(opts: {
	backgroundGradientPresetId?: number;
	theme?: any;
	custom?: any;
}) {
	const creators = getAppearanceCreators();
	const BINARY_READ_OPTIONS = getBinaryReadOptions();
	const gradientPresetId = opts.backgroundGradientPresetId ?? -1;

	if (!creators?.Preloaded || !creators.Appearance || !creators.ClientTheme || !BINARY_READ_OPTIONS) {
		BetterDiscord.Logger.warn(
			"[clientThemes] Proto action creators unavailable; falling back to gradient dispatch only."
		);
		if (gradientPresetId >= 0) {
			GlobalModules.Dispatcher.dispatch({
				type: "UPDATE_BACKGROUND_GRADIENT_PRESET",
				presetId: gradientPresetId,
			});
		}
		return false;
	}

	const { Preloaded, Appearance, ClientTheme } = creators;
	const themeProto = normalizeThemeToProto(opts.theme);

	const currentAppearanceSettings = Preloaded.getCurrentValue?.()?.appearance;
	const newAppearanceProto =
		currentAppearanceSettings != null
			? Appearance.fromBinary(Appearance.toBinary(currentAppearanceSettings), BINARY_READ_OPTIONS)
			: Appearance.create();

	newAppearanceProto.theme = themeProto;

	const clientThemeSettings = buildClientThemeSettings(ClientTheme, gradientPresetId, opts.custom);
	if (clientThemeSettings) {
		newAppearanceProto.clientThemeSettings ??= clientThemeSettings;
		if (opts.custom) {
			newAppearanceProto.clientThemeSettings.customUserThemeSettings =
				clientThemeSettings.customUserThemeSettings;
			newAppearanceProto.clientThemeSettings.backgroundGradientPresetId = undefined;
		} else if (gradientPresetId >= 0) {
			newAppearanceProto.clientThemeSettings.backgroundGradientPresetId =
				clientThemeSettings.backgroundGradientPresetId;
			newAppearanceProto.clientThemeSettings.customUserThemeSettings = undefined;
		}
	} else {
		newAppearanceProto.clientThemeSettings = undefined;
	}

	const proto = Preloaded.ProtoClass.create();
	proto.appearance = newAppearanceProto;

	GlobalModules.Dispatcher.dispatch({
		type: "USER_SETTINGS_PROTO_UPDATE",
		local: true,
		partial: true,
		settings: {
			type: 1,
			proto,
		},
	});

	if (gradientPresetId >= 0 && !opts.custom) {
		GlobalModules.Dispatcher.dispatch({
			type: "UPDATE_BACKGROUND_GRADIENT_PRESET",
			presetId: gradientPresetId,
		});
	}

	return true;
}

export function applySavedClientTheme() {
	const customUserThemeSettings: any = SettingsStore.get("customUserThemeSettings");
	const gradientPresetId: number = SettingsStore.get("lastGradientSettingStore");

	if (customUserThemeSettings?.custom) {
		try {
			CustomUserThemeState?.state?.getState?.()?.setAll?.({
				colors: customUserThemeSettings.custom?.colors,
				chassisMixAmount: customUserThemeSettings.custom?.baseMix,
				gradientAngle: customUserThemeSettings.custom?.gradientAngle,
			});
		} catch {
			/* ignore */
		}
	} else {
		try {
			CustomUserThemeState?.state?.setState?.(CustomUserThemeState.state.getInitialState());
		} catch {
			/* ignore */
		}
	}

	const isSystem = customUserThemeSettings?.theme === "system";
	const theme =
		!isSystem && Object.values(ThemeEnum).includes(customUserThemeSettings?.theme)
			? customUserThemeSettings.theme
			: ThemeEnum.DARK;

	applyLocalProtoTheme({
		backgroundGradientPresetId: gradientPresetId,
		theme,
		custom: customUserThemeSettings?.custom || undefined,
	});

	GlobalModules.Dispatcher.dispatch({
		type: "SELECTIVELY_SYNCED_USER_SETTINGS_UPDATE",
		changes: {
			appearance: {
				shouldSync: false,
				settings: {
					clientThemeSettings: customUserThemeSettings?.custom
						? customUserThemeSettings.custom
						: gradientPresetId > -1
							? { backgroundGradientPresetId: gradientPresetId }
							: null,
					theme,
					useSystemTheme: isSystem ? 2 : 1,
					developerMode: true,
				},
			},
		},
	});
}

function persistThemeSelection(args: any) {
	const custom = args?.customUserThemeSettings ? args.customUserThemeSettings : false;
	const theme = normalizeThemeToString(args?.theme);
	SettingsStore.set("customUserThemeSettings", {
		custom,
		theme,
	});
	SettingsStore.set(
		"lastGradientSettingStore",
		args?.backgroundGradientPresetId >= 0 ? args.backgroundGradientPresetId : -1
	);
}

function handleSaveClientTheme(args: any, originalFunction: Function, thisArg: any) {
	if (!SettingsStore.get("clientThemes")) {
		return originalFunction.apply(thisArg, [args]);
	}

	persistThemeSelection(args);

	const premiumType = UserStore?.getCurrentUser?.()?.premiumType ?? 0;
	if (premiumType === 2) {
		return originalFunction.apply(thisArg, [args]);
	}

	applyLocalProtoTheme({
		backgroundGradientPresetId: args?.backgroundGradientPresetId,
		theme: args?.theme,
		custom: args?.customUserThemeSettings || undefined,
	});

	if (args?.customUserThemeSettings) {
		try {
			CustomUserThemeState?.state?.getState?.()?.setAll?.({
				colors: args.customUserThemeSettings?.colors,
				chassisMixAmount:
					args.customUserThemeSettings?.baseMix ??
					args.customUserThemeSettings?.chassisMixAmount,
				gradientAngle: args.customUserThemeSettings?.gradientAngle,
			});
		} catch {
			/* ignore */
		}
	}
}

function handleProtoChange(proto: any, user?: any) {
	try {
		if (!SettingsStore.get("clientThemes")) return;
		if (proto == null || typeof proto === "string") return;

		const premiumType: number =
			user?.premium_type ?? UserStore?.getCurrentUser?.()?.premiumType ?? 0;
		if (premiumType === 2) return;

		const creators = getAppearanceCreators();
		if (!creators?.Appearance) return;

		const gradientPresetId = SettingsStore.get("lastGradientSettingStore");
		const customUserThemeSettings: any = SettingsStore.get("customUserThemeSettings");
		const hasCustom = !!customUserThemeSettings?.custom;
		if (gradientPresetId < 0 && !hasCustom) return;

		proto.appearance ??= creators.Appearance.create();

		const UserSettingsProtoStore = getUserSettingsProtoStore();
		const storeAppearance = UserSettingsProtoStore?.settings?.appearance;

		const clientThemeSettings = creators.ClientTheme
			? buildClientThemeSettings(
					creators.ClientTheme,
					gradientPresetId,
					hasCustom ? customUserThemeSettings.custom : undefined
				)
			: storeAppearance?.clientThemeSettings;

		const theme =
			storeAppearance?.theme ??
			normalizeThemeToProto(customUserThemeSettings?.theme ?? ThemeEnum.DARK);

		proto.appearance = creators.Appearance.create({
			...proto.appearance,
			theme,
			clientThemeSettings,
		});
	} catch (err) {
		BetterDiscord.Logger.error("[clientThemes] handleProtoChange failed:", err);
	}
}

function isSaveClientThemeFn(value: any): boolean {
	if (typeof value !== "function") return false;
	const src = value.toString?.() ?? "";
	return (
		src.includes("backgroundGradientPresetId") &&
		src.includes("customUserThemeSettings") &&
		(src.includes("SELECTIVELY_SYNCED_USER_SETTINGS_UPDATE") || src.includes("updateAsync"))
	);
}

function patchIsPreviewGetter() {
	if (originalIsPreviewGetter) return true;

	const store = getClientThemesBackgroundStore();
	if (!store) {
		BetterDiscord.Logger.warn("[clientThemes] ClientThemesBackgroundStore not found");
		return false;
	}

	const proto = Object.getPrototypeOf(store);
	const desc = Object.getOwnPropertyDescriptor(proto, "isPreview");
	if (!desc?.get) {
		BetterDiscord.Logger.warn("[clientThemes] isPreview getter not found on store prototype");
		return false;
	}

	originalIsPreviewGetter = desc.get;
	Object.defineProperty(proto, "isPreview", {
		configurable: true,
		enumerable: desc.enumerable,
		get() {
			if (SettingsStore.get("clientThemes")) return false;
			return originalIsPreviewGetter!.call(this);
		},
	});

	// Nudge React subscribers so Appearance re-reads isPreview=false.
	try {
		store.emitChange?.();
		UserStore?.emitChange?.();
	} catch {
		/* ignore */
	}

	return true;
}

function restoreIsPreviewGetter() {
	if (!originalIsPreviewGetter) return;
	const store = getClientThemesBackgroundStore();
	if (!store) return;
	const proto = Object.getPrototypeOf(store);
	Object.defineProperty(proto, "isPreview", {
		configurable: true,
		enumerable: true,
		get: originalIsPreviewGetter,
	});
	originalIsPreviewGetter = null;
}

function patchSaveClientTheme(patcher: any) {
	// Prefer getWithKey so we patch Discord's real export, not a getMangled copy.
	const withKey = BetterDiscord.Webpack.getWithKey?.(isSaveClientThemeFn, {
		searchExports: true,
	});

	if (Array.isArray(withKey) && withKey[0] && withKey[1]) {
		const [mod, key] = withKey;
		patcher.instead(mod, key, (_: any, args: any, original: Function) =>
			handleSaveClientTheme(args[0], original, _)
		);
		return true;
	}

	// Fallback: module that also contains updateTheme.
	const mod = BetterDiscord.Webpack.getModule(
		BetterDiscord.Webpack.Filters.bySource(
			"backgroundGradientPresetId",
			"customUserThemeSettings",
			"updateTheme"
		)
	);
	if (!mod) return false;

	const key = Object.keys(mod).find((k) => isSaveClientThemeFn(mod[k]));
	if (!key) return false;

	patcher.instead(mod, key, (_: any, args: any, original: Function) =>
		handleSaveClientTheme(args[0], original, _)
	);
	return true;
}

export default {
	name: "clientThemes",
	description: "Saves and applies gradient client themes.",
	waitFor: [
		BetterDiscord.Webpack.Filters.byStoreName("ClientThemesBackgroundStore"),
	],
	apply(finale: any, patcher: any) {
		if (SettingsStore.get("clientThemes")) {
			patchIsPreviewGetter();
			setTimeout(() => {
				try {
					applySavedClientTheme();
				} catch (err) {
					BetterDiscord.Logger.error("[clientThemes] startup apply failed:", err);
				}
			}, 0);
		}

		SettingsStore.subscribe("clientThemes", (enabled) => {
			if (enabled) {
				patchIsPreviewGetter();
				UserStore?.emitChange?.();
			} else {
				restoreIsPreviewGetter();
				UserStore?.emitChange?.();
			}
		});

		const savedOk = patchSaveClientTheme(patcher);
		if (!savedOk) {
			BetterDiscord.Logger.warn(
				"[clientThemes] Could not locate saveClientTheme (u_); persistence may fail."
			);
		}

		if (GlobalModules.Dispatcher?.dispatch) {
			patcher.before(GlobalModules.Dispatcher, "dispatch", (_: any, [action]: any) => {
				if (!action || !SettingsStore.get("clientThemes")) return;

				if (action.type === "CONNECTION_OPEN") {
					handleProtoChange(action.userSettingsProto, action.user);
				}

				if (
					action.type === "USER_SETTINGS_PROTO_UPDATE" &&
					!action.local &&
					action.settings?.proto
				) {
					handleProtoChange(action.settings.proto);
				}

				// Persist preset id whenever Discord updates the gradient (preview or apply).
				if (
					action.type === "UPDATE_BACKGROUND_GRADIENT_PRESET" &&
					action.presetId != null &&
					action.presetId >= 0
				) {
					SettingsStore.set("lastGradientSettingStore", action.presetId);
					SettingsStore.set("customUserThemeSettings", {
						custom: false,
						theme: SettingsStore.get("customUserThemeSettings")?.theme ?? "dark",
					});
				}

				// Exit Preview would wipe the gradient while isPreview was true — re-apply ours after.
				if (action.type === "RESET_PREVIEW_CLIENT_THEME") {
					const presetId = SettingsStore.get("lastGradientSettingStore");
					if (presetId >= 0) {
						setTimeout(() => {
							try {
								applySavedClientTheme();
							} catch (err) {
								BetterDiscord.Logger.error(
									"[clientThemes] re-apply after preview reset failed:",
									err
								);
							}
						}, 0);
					}
				}
			});
		}
	},
	revert() {
		restoreIsPreviewGetter();
	},
};
