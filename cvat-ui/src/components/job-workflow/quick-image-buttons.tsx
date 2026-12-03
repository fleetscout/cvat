// Copyright (C) CVAT.ai Corporation
//
// SPDX-License-Identifier: MIT

import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Button from 'antd/lib/button';
import {
    BgColorsOutlined, BulbOutlined, HighlightOutlined, SwapOutlined, UndoOutlined,
} from '@ant-design/icons';

import CVATTooltip from 'components/common/cvat-tooltip';
import { CombinedState } from 'reducers';
import {
    changeBrightnessLevel, changeContrastLevel, switchImageGrayscale, switchImageInvert,
} from 'actions/settings-actions';

// Each click moves to the next level, then back to normal
export const BRIGHTNESS_STEPS = [100, 175, 250, 350];
export const CONTRAST_STEPS = [100, 150, 200];

export function nextStep(steps: number[], current: number): number {
    const next = steps.find((step) => step > current);
    return next === undefined ? steps[0] : next;
}

// One-click image adjustments in the annotation top bar, so dark frames (low cameras, night scans)
// can be read without opening the image settings. They change the view only, never the image.
function QuickImageButtons(): JSX.Element {
    const dispatch = useDispatch();
    const brightness = useSelector((state: CombinedState) => state.settings.player.brightnessLevel);
    const contrast = useSelector((state: CombinedState) => state.settings.player.contrastLevel);
    const grayscale = useSelector((state: CombinedState) => state.settings.player.imageGrayscale);
    const invert = useSelector((state: CombinedState) => state.settings.player.imageInvert);
    const changed = brightness !== 100 || contrast !== 100 || grayscale || invert;

    const cls = (name: string, active: boolean): string => (
        `cvat-annotation-header-${name}-button cvat-annotation-header-button` +
        `${active ? ' cvat-button-active' : ''}`
    );

    return (
        <>
            <CVATTooltip overlay={`Brightness ${brightness}%. Click for the next level`}>
                <Button
                    type='link'
                    className={cls('brightness', brightness !== 100)}
                    // Send to Review's label is wider than its button, so keep clear of it
                    style={{ marginLeft: 16 }}
                    onClick={() => dispatch(changeBrightnessLevel(nextStep(BRIGHTNESS_STEPS, brightness)))}
                >
                    <BulbOutlined />
                    {brightness === 100 ? 'Bright' : `${brightness}%`}
                </Button>
            </CVATTooltip>
            <CVATTooltip overlay={`Contrast ${contrast}%. Click for the next level`}>
                <Button
                    type='link'
                    className={cls('contrast', contrast !== 100)}
                    onClick={() => dispatch(changeContrastLevel(nextStep(CONTRAST_STEPS, contrast)))}
                >
                    <HighlightOutlined />
                    {contrast === 100 ? 'Contrast' : `${contrast}%`}
                </Button>
            </CVATTooltip>
            <CVATTooltip overlay='Show the image in greyscale'>
                <Button
                    type='link'
                    className={cls('grayscale', grayscale)}
                    onClick={() => dispatch(switchImageGrayscale(!grayscale))}
                >
                    <BgColorsOutlined />
                    Grey
                </Button>
            </CVATTooltip>
            <CVATTooltip overlay='Invert the colours of the image'>
                <Button
                    type='link'
                    className={cls('invert', invert)}
                    onClick={() => dispatch(switchImageInvert(!invert))}
                >
                    <SwapOutlined />
                    Invert
                </Button>
            </CVATTooltip>
            {changed && (
                <CVATTooltip overlay='Back to the normal image'>
                    <Button
                        type='link'
                        className={cls('image-reset', false)}
                        onClick={() => {
                            dispatch(changeBrightnessLevel(100));
                            dispatch(changeContrastLevel(100));
                            dispatch(switchImageGrayscale(false));
                            dispatch(switchImageInvert(false));
                        }}
                    >
                        <UndoOutlined />
                        Normal
                    </Button>
                </CVATTooltip>
            )}
        </>
    );
}

export default React.memo(QuickImageButtons);
