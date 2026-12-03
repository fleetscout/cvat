// Copyright (C) CVAT.ai Corporation
//
// SPDX-License-Identifier: MIT

import React, { useEffect, useState } from 'react';
import Modal from 'antd/lib/modal';
import Select from 'antd/lib/select';
import InputNumber from 'antd/lib/input-number';
import Button from 'antd/lib/button';
import Text from 'antd/lib/typography/Text';
import notification from 'antd/lib/notification';

import { Job } from 'cvat-core-wrapper';
import {
    UserOption, displayName, searchUsers, splitJobBetween,
} from './api';

interface Props {
    job: Job;
    onClose: () => void;
    onDone: () => void;
}

function sizes(total: number, parts: number): number[] {
    const base = Math.floor(total / parts);
    const extra = total % parts;
    return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0));
}

function SplitJobModal({ job, onClose, onDone }: Readonly<Props>): JSX.Element {
    const [options, setOptions] = useState<UserOption[]>([]);
    const [chosen, setChosen] = useState<UserOption[]>([]);
    const [counts, setCounts] = useState<(number | null)[]>([]);
    const [saving, setSaving] = useState(false);
    const frames = job.frameCount ?? (job.stopFrame - job.startFrame + 1);

    const load = (search: string): void => {
        searchUsers(search).then(setOptions).catch(() => setOptions([]));
    };

    useEffect(() => load(''), []);

    // Everyone starts with an equal share; changing the people starts the shares again
    useEffect(() => {
        setCounts(chosen.length ? sizes(frames, chosen.length) : []);
    }, [chosen.length, frames]);

    const total = counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
    const tooMany = chosen.length > frames;
    const allSet = counts.length === chosen.length && counts.every((count) => !!count && count >= 1);
    const left = frames - total;
    // Frames nobody takes stay behind as a spare job with no one assigned. One person alone must leave some spare.
    const valid = chosen.length >= 1 && !tooMany && allSet && left >= 0 && (chosen.length >= 2 || left > 0);
    const preview = [
        ...chosen.map((user, i) => `${displayName(user)}: ${counts[i] ?? 0}`),
        ...(left > 0 ? [`unassigned: ${left}`] : []),
    ].join(', ');

    const setCount = (index: number, value: number | null): void => {
        setCounts((current) => current.map((count, i) => (i === index ? value : count)));
    };

    // Gives whatever is left over (or takes the excess) from the last person
    const fillLast = (): void => {
        setCounts((current) => {
            const others = current.slice(0, -1).reduce<number>((sum, count) => sum + (count ?? 0), 0);
            return [...current.slice(0, -1), Math.max(0, frames - others)];
        });
    };

    const onOk = async (): Promise<void> => {
        setSaving(true);
        try {
            const jobs = await splitJobBetween(
                job.id,
                chosen.map((user) => user.id),
                counts.map((count) => count as number),
            );
            notification.success({
                message: `Job ${job.id} split into ${jobs.length} jobs`,
                description: preview,
                className: 'cvat-notification-split-job-done',
            });
            onDone();
        } catch (error: unknown) {
            notification.error({
                message: 'Could not split the job',
                description: error instanceof Error ? error.message : String(error),
                className: 'cvat-notification-split-job-failed',
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open
            className='cvat-modal-split-job'
            title={`Split job ${job.id} between people`}
            okText='Split'
            okButtonProps={{ disabled: !valid, loading: saving }}
            onOk={onOk}
            onCancel={onClose}
            destroyOnClose
        >
            <Text>
                {`This job has ${frames} frames. Choose who to share it with, in order. `}
                Each person gets a run of frames, with any pre-labels on them. Shares start equal;
                change the numbers to give someone more or fewer. Frames you do not give to anyone
                stay as a spare job in Unassigned, to hand out later.
            </Text>
            <Select
                mode='multiple'
                showSearch
                allowClear
                className='cvat-split-job-users'
                style={{ width: '100%', margin: '12px 0' }}
                placeholder='Choose one or more people'
                filterOption={false}
                onSearch={load}
                value={chosen.map((user) => user.id)}
                options={[...options, ...chosen.filter((user) => !options.some((option) => option.id === user.id))]
                    .map((user) => ({ value: user.id, label: displayName(user) }))}
                onChange={(ids: number[]) => {
                    const known = new Map([...options, ...chosen].map((user) => [user.id, user]));
                    setChosen(ids.map((id) => known.get(id)).filter(Boolean) as UserOption[]);
                }}
            />
            {chosen.length >= 1 && !tooMany && (
                <div className='cvat-split-job-counts' style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {chosen.map((user, i) => (
                        <div
                            key={user.id}
                            className='cvat-split-job-count-row'
                            style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                            }}
                        >
                            <Text className='cvat-split-job-count-name' ellipsis>{displayName(user)}</Text>
                            <InputNumber
                                className='cvat-split-job-count-input'
                                min={1}
                                max={frames}
                                precision={0}
                                value={counts[i]}
                                onChange={(value) => setCount(i, value as number | null)}
                                addonAfter='frames'
                                style={{ width: 170 }}
                            />
                        </div>
                    ))}
                    <div
                        className='cvat-split-job-count-total'
                        style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap',
                        }}
                    >
                        <Text
                            className='cvat-split-job-count-left'
                            type={left < 0 || (left === 0 && chosen.length < 2) ? 'danger' : 'secondary'}
                        >
                            {left === 0 && chosen.length >= 2 && `All ${frames} frames shared out`}
                            {left === 0 && chosen.length < 2 &&
                                'Give this person fewer frames to leave some spare, or choose more people'}
                            {left > 0 && `${left} of ${frames} frames stay unassigned as a spare job`}
                            {left < 0 && `${-left} frames too many: this job has ${frames}`}
                        </Text>
                        <span>
                            {left !== 0 && (
                                <Button type='link' size='small' onClick={fillLast}>
                                    {`Give the rest to ${displayName(chosen[chosen.length - 1])}`}
                                </Button>
                            )}
                            <Button
                                type='link'
                                size='small'
                                onClick={() => setCounts(sizes(frames, chosen.length))}
                            >
                                Share evenly
                            </Button>
                        </span>
                    </div>
                </div>
            )}
            {tooMany && <Text type='danger'>More people than frames. Choose fewer people.</Text>}
        </Modal>
    );
}

export default React.memo(SplitJobModal);
