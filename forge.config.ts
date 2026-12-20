import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { AutoUnpackNativesPlugin } from '@electron-forge/plugin-auto-unpack-natives';
import { VitePlugin } from '@electron-forge/plugin-vite';

import * as fs from "fs";
import * as path from "path";
import { APP_VERSION } from "./src/version.ts";
import MakerDMG from "@electron-forge/maker-dmg";
import PublisherGithub from "@electron-forge/publisher-github";
import MakerFlatpak from '@electron-forge/maker-flatpak'

const appName = "Countdown";

const osxNotarize = process.env.SKIP_NOTARIZATION ? undefined : {
  appleId: process.env.APPLE_ID ?? "",
  appleIdPassword: process.env.APPLE_ID_PASSWORD ?? "",
  teamId: process.env.APPLE_TEAM_ID ?? ""
}

const config: ForgeConfig = {
  packagerConfig: {
    asar: {
      unpack: "**/node_modules/{grandiose,openmediatransport}/**/*",
    },
    osxSign: process.env.SKIP_NOTARIZATION ? undefined : true,
    osxNotarize,
    icon: "src/icons/icon.icns",
    win32metadata: {
      "CompanyName": "CVM Eventi",
      "ProductName": "Countdown"
    },
    appCategoryType: "public.app-category.utilities",
    name: appName,
    executableName: "countdown",
    derefSymlinks: true,
  },
  rebuildConfig: {},
  makers: [
    new MakerSquirrel({
      name: "countdown",
    }),
    new MakerZIP({}, ['darwin']),
    // NDI 6 on Linux links against the Avahi client library and discovers sources
    // through the Avahi daemon.
    new MakerRpm({options: {icon: path.resolve('src/icons/icon.png'), requires: ['avahi-libs']}}),
    new MakerDeb({options: {
      icon: path.resolve('src/icons/icon.png'),
      depends: ['libavahi-client3'],
      recommends: ['avahi-daemon'],
    }}),
    new MakerDMG(),
    new MakerFlatpak({
      options: {
        categories: ['Utility'],
        files: []
      }
    }, []) // No platforms: Flatpak builds are disabled
  ],
  plugins: [
    new AutoUnpackNativesPlugin({}),
    new VitePlugin({
      build: [
        {
          entry: 'src/main/index.ts',
          config: 'vite.main.config.ts',
          target: 'main',
        },
        {
          entry: 'src/preload/index.ts',
          config: 'vite.preload.config.ts',
          target: 'preload',
        }
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.ts',
        },
        {
          name: 'remote',
          config: 'vite.remote.config.ts',
        },
      ],
    }),
    {
      name: "@timfish/forge-externals-plugin",
      config: {
        "externals": ["grandiose", "openmediatransport"],
        "includeDeps": true,
      }
    }
  ],
  publishers: [
    new PublisherGithub({
      repository: {
        owner: "CVMEventi",
        name: "Countdown"
      }
    })
  ],
  hooks: {
    packageAfterPrune: async (config, buildPath) => {
      // grandiose and openmediatransport only need build/Release at runtime: the
      // addon and the native libraries copied next to it. ndi/ and lib/ hold a
      // second copy of those libraries for linking, obj.target and .deps are
      // compiler output, and node_gyp_bins is a link to the build machine's
      // Python that breaks signing.
      const unused = {
        grandiose: ['ndi', 'src'],
        openmediatransport: ['lib', 'src', 'node-addon-api'],
      };
      for (const [name, paths] of Object.entries(unused)) {
        const dir = path.join(buildPath, 'node_modules', name);
        for (const unusedPath of [...paths, 'build/Release/obj.target', 'build/Release/.deps', 'build/node_gyp_bins']) {
          await fs.promises.rm(path.join(dir, unusedPath), { recursive: true, force: true });
        }
      }
    },
    postMake: async (forgeConfig, results) => {
      if (process.env.CI) {
        const version = APP_VERSION;

        return results.map((result) => {
          let currentArch: string = result.arch;
          if (result.arch === "ia32") {
            currentArch = "x86";
          }

          result.artifacts = result.artifacts.map((artifact) => {
            // Squirrel parses package filenames to determine versions and update
            // types. Keep its generated names and matching manifest intact.
            if (path.basename(artifact) === 'RELEASES' || path.extname(artifact) === '.nupkg') {
              return artifact;
            }

            let os = 'Unknown';
            if (artifact.includes('deb')
              || artifact.includes('rpm')) {
              os = 'Linux';
            } else if (artifact.includes("dmg")
              || artifact.includes("zip")) {
              os = 'macOS';
            } else if (artifact.includes("msi")
              || artifact.includes("exe")
              || artifact.includes("nupkg")) {
              os = 'Windows';
            }
            const extension = path.extname(artifact)
            const newName = `${appName}-${os}-${currentArch}-${version}${extension}`;
            const outputDir = path.dirname(artifact);
            fs.renameSync(artifact, path.join(outputDir, newName));
            return path.join(outputDir, newName);
          })

          return result;
        })
      }
    },
  }
};

export default config;
