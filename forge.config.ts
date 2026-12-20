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
    postPackage: async (forgeConfig, { outputPaths, platform }) => {
      if (platform !== 'win32') return;

      // OMT loads its codec dynamically using the Windows executable search path.
      for (const outputPath of outputPaths) {
        await fs.promises.copyFile(
          path.join(outputPath, 'resources', 'app.asar.unpacked', 'node_modules',
            'openmediatransport', 'build', 'Release', 'libvmx.dll'),
          path.join(outputPath, 'libvmx.dll'),
        );
      }
    },
    packageAfterPrune: async (config, buildPath) => {
      // grandiose only needs build/Release at runtime: grandiose.node and the NDI
      // library next to it. ndi/ holds a second copy of that library for linking,
      // obj.target the compiler output, and node_gyp_bins a link to the build
      // machine's Python that breaks signing.
      const grandiose = path.join(buildPath, 'node_modules', 'grandiose');
      for (const unused of ['ndi', 'src', 'build/Release/obj.target', 'build/node_gyp_bins']) {
        await fs.promises.rm(path.join(grandiose, unused), { recursive: true, force: true });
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
