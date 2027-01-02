/*
* Dhruva GNOME Extension
* Copyright (C) 2026 NarkAgni
*
* This program is free software: you can redistribute it and/or modify
* it under the terms of the GNU General Public License as published by
* the Free Software Foundation, either version 3 of the License, or
* any later version.
*
* This program is distributed in the hope that it will be useful,
* but WITHOUT ANY WARRANTY; without even the implied warranty of
* MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
* GNU General Public License for more details.
*
* You should have received a copy of the GNU General Public License
* along with this program. If not, see <https://www.gnu.org/licenses/>.
*/


import System from 'system';

import { runAll } from './lib/assert.js';

import './SettingsManager.test.js';
import './LayoutMode.test.js';
import './AutoHideGeometry.test.js';
import './DockHold.test.js';
import './DockGeometryCalculator.test.js';
import './Color.test.js';
import './MagnifierMath.test.js';
import './MagnifierScene.test.js';
import './MagnifierSceneFixture.test.js';
import './DockLayoutSettle.test.js';
import './BackgroundPlacement.test.js';
import './TooltipFade.test.js';
import './LaunchMatcher.test.js';
import './GpuLaunch.test.js';
import './Presets.test.js';
import './DropZone.test.js';
import './DockOrder.test.js';
import './OrderedWriter.test.js';
import './StageFrameWatcher.test.js';
import './Mounts.test.js';
import './DriveActions.test.js';
import './KeybindingClash.test.js';
import './Perf.test.js';
import './PlaybackTick.test.js';
import './SharedInstance.test.js';
import './ShownApps.test.js';
import './MediaPlayerWatch.test.js';
import './PendingCalls.test.js';
import './LyricsClient.test.js';
import './ArtCacheName.test.js';
import './ArtCacheWrite.test.js';
import './ArtCopies.test.js';
import './FailedCovers.test.js';
import './CoverDownloader.test.js';
import './FolderIconFiles.test.js';
import './FolderPlacement.test.js';
import './GTypeNames.test.js';
import './ProductName.test.js';
import './GlassSources.test.js';
import './MenuGlass.test.js';
import './FileIndex.test.js';
import './LyricsQuery.test.js';
import './Calculator.test.js';
import './HeldEffects.test.js';
import './TrayIndicatorId.test.js';
import './LoginOverview.test.js';
import './ImportRules.test.js';
import './DockState.test.js';
import './DropFrames.test.js';


System.exit(await runAll({ verbose: System.programArgs.includes('--verbose') }) > 0 ? 1 : 0);