import SettingsStore from "../../global/stores/SettingsStore.ts";
import { BetterDiscord } from "@shared/*";

const bypassMap: Record<string, string> = {
	emojisEverywhere: "emojiBypass",
	animatedEmojis: "emojiBypass",
	appIcons: "unlockAppIcons",
	clientThemes: "clientThemes",
	soundboardEverywhere: "soundmojiEnabled",
};

function resolveSettingKey(feature: any): string | undefined {
	if (feature == null) return undefined;
	if (typeof feature === "string") return bypassMap[feature];
	return bypassMap[feature.name] ?? bypassMap[feature.id];
}

function forceClientThemesStoreRefresh() {
	try {
		const { UserStore } = BetterDiscord.Webpack.Stores;
		UserStore?.emitChange?.();
	} catch {
		/* ignore */
	}
}

export default {
	name: "canUserUse",
	description: "Unlocks nitro-locked features based on settings.",
	// Wait until PremiumUtils (canUseClientThemes) exists — top-level getByKeys can miss it.
	waitFor: [
		BetterDiscord.Webpack.Filters.bySource(
			"canUseClientThemes:",
			"canUseCustomStickersEverywhere:"
		),
	],
	apply(finale: any, patcher: any) {
		const canUserUse = BetterDiscord.Webpack.getMangled(
			BetterDiscord.Webpack.Filters.bySource(".getFeatureValue(", "isPremium"),
			{
				canUserUse: (x) =>
					typeof x === "function" && x.toString?.().includes?.(".getFeatureValue("),
			},
			{ mapDeclarations: true }
		);

		if (canUserUse?.canUserUse) {
			patcher.instead(canUserUse, "canUserUse", (_, [feature, user], originalFunction) => {
				const settingKey = resolveSettingKey(feature);
				if (settingKey && SettingsStore.get(settingKey as any)) return true;
				return originalFunction(feature, user);
			});
		}

		// This is the object ClientThemesBackgroundStore checks:
		//   T.Ay.canUseClientThemes(UserStore.getCurrentUser())
		const premiumUtils =
			finale.modules?.[0] ??
			BetterDiscord.Webpack.getModule(
				BetterDiscord.Webpack.Filters.byKeys(
					"canUseClientThemes",
					"canUseCustomStickersEverywhere"
				)
			);

		if (premiumUtils?.canUseClientThemes) {
			patcher.instead(premiumUtils, "canUseClientThemes", (_, args, originalFunction) => {
				if (SettingsStore.get("clientThemes")) return true;
				return originalFunction.apply(_, args);
			});
		} else {
			BetterDiscord.Logger.warn(
				"[canUserUse] could not find canUseClientThemes on PremiumUtils"
			);
		}

		if (premiumUtils?.canUsePremiumAppIcons) {
			patcher.instead(premiumUtils, "canUsePremiumAppIcons", (_, args, originalFunction) => {
				if (SettingsStore.get("unlockAppIcons")) return true;
				return originalFunction.apply(_, args);
			});
		}

		// ClientThemesBackgroundStore caches !canUseClientThemes as L / isPreview.
		// Force it to re-sync after our patch so clicks stop opening Preview Mode.
		forceClientThemesStoreRefresh();
		setTimeout(forceClientThemesStoreRefresh, 500);
	},
};
