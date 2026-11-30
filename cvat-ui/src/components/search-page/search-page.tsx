// Copyright (C) CVAT.ai Corporation
//
// SPDX-License-Identifier: MIT

import './styles.scss';
import React, {
    useCallback, useEffect, useMemo, useState,
} from 'react';
import { useHistory } from 'react-router';
import Select from 'antd/lib/select';
import Segmented from 'antd/lib/segmented';
import Pagination from 'antd/lib/pagination';
import Empty from 'antd/lib/empty';
import Spin from 'antd/lib/spin';
import Tag from 'antd/lib/tag';
import Text from 'antd/lib/typography/Text';
import notification from 'antd/lib/notification';

import { getCore } from 'cvat-core-wrapper';
import FrameThumbnail from './frame-thumbnail';
import {
    MatchMode, SearchResult, searchFramesByLabel,
} from './api';

const core = getCore();

interface ProjectOption {
    value: number;
    label: string;
}

interface LabelInfo {
    id: number;
    name: string;
    color: string;
}

const PAGE_SIZE = 48;

// Same names as the Board columns
const STAGES = [
    { value: '', label: 'Any stage' },
    { value: 'annotation', label: 'Annotating' },
    { value: 'validation', label: 'Review' },
    { value: 'acceptance', label: 'Accepted' },
];
const STAGE_NAMES: Record<string, string> = {
    annotation: 'Annotating', validation: 'Review', acceptance: 'Accepted',
};

const PROJECT_STORAGE_KEY = 'cvat.search.project';
const BOARD_PROJECT_STORAGE_KEY = 'cvat.board.project';

function loadProject(): ProjectOption | null {
    for (const key of [PROJECT_STORAGE_KEY, BOARD_PROJECT_STORAGE_KEY]) {
        try {
            const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
            if (stored && typeof stored.value === 'number' && typeof stored.label === 'string') {
                return stored;
            }
        } catch (_error: unknown) {
            // Storage can be unavailable, for example in a private window
        }
    }
    return null;
}

function saveProject(project: ProjectOption | null): void {
    try {
        if (project) {
            localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(project));
        } else {
            localStorage.removeItem(PROJECT_STORAGE_KEY);
        }
    } catch (_error: unknown) {
        // Storage can be unavailable, for example in a private window
    }
}

function SearchPageComponent(): JSX.Element {
    const history = useHistory();
    const [project, setProject] = useState<ProjectOption | null>(loadProject);
    const [projectOptions, setProjectOptions] = useState<ProjectOption[]>([]);
    const [labels, setLabels] = useState<LabelInfo[]>([]);
    const [labelIds, setLabelIds] = useState<number[]>([]);
    const [match, setMatch] = useState<MatchMode>('any');
    const [stage, setStage] = useState('');
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<SearchResult | null>(null);
    const [loading, setLoading] = useState(false);

    const labelById = useMemo(() => new Map(labels.map((label) => [label.id, label])), [labels]);

    const searchProjects = async (value: string): Promise<void> => {
        try {
            const projects = await core.projects.get({
                page: 1,
                pageSize: 10,
                sort: 'name',
                ...(value ? { search: value } : {}),
            });
            setProjectOptions(projects.map((found: { id: number; name: string }) => ({
                value: found.id,
                label: found.name,
            })));
        } catch (_error: unknown) {
            setProjectOptions([]);
        }
    };

    // The classes on offer are the chosen project's labels
    useEffect(() => {
        setLabels([]);
        setLabelIds([]);
        setResult(null);
        if (!project) return;
        core.projects.get({ id: project.value })
            .then(([found]: any[]) => {
                setLabels((found?.labels ?? [])
                    .filter((label: any) => !label.parentID)
                    .map((label: any) => ({ id: label.id, name: label.name, color: label.color })));
            })
            .catch(() => {
                notification.error({ message: 'Could not load the classes of this project' });
            });
    }, [project?.value]);

    useEffect(() => setPage(1), [project?.value, labelIds, match, stage]);

    const runSearch = useCallback(async (): Promise<void> => {
        if (!project || !labelIds.length) {
            setResult(null);
            return;
        }
        setLoading(true);
        try {
            setResult(await searchFramesByLabel({
                projectId: project.value,
                labelIds,
                match,
                stage: stage || null,
                page,
                pageSize: PAGE_SIZE,
            }));
        } catch (error: unknown) {
            notification.error({
                message: 'Search failed',
                description: error instanceof Error ? error.message : String(error),
            });
        } finally {
            setLoading(false);
        }
    }, [project?.value, labelIds, match, stage, page]);

    useEffect(() => {
        runSearch();
    }, [runSearch]);

    const framesFor = (labelId: number): number | null => (
        result?.labels.find((item) => item.label_id === labelId)?.frames ?? null
    );

    return (
        <div className='cvat-search-page'>
            <div className='cvat-search-toolbar'>
                <Text className='cvat-search-title'>Search</Text>
                <Select
                    className='cvat-search-project-select'
                    showSearch
                    allowClear
                    labelInValue
                    placeholder='Project'
                    filterOption={false}
                    value={project ?? undefined}
                    options={projectOptions}
                    onFocus={() => searchProjects('')}
                    onSearch={searchProjects}
                    onChange={(value: ProjectOption | undefined) => {
                        const chosen = value ? { value: value.value, label: String(value.label) } : null;
                        setProject(chosen);
                        saveProject(chosen);
                    }}
                />
                <Select
                    className='cvat-search-label-select'
                    mode='multiple'
                    allowClear
                    placeholder={project ? 'Classes, e.g. dent' : 'Choose a project first'}
                    disabled={!project}
                    value={labelIds}
                    optionFilterProp='label'
                    options={labels.map((label) => ({ value: label.id, label: label.name }))}
                    onChange={setLabelIds}
                    tagRender={({ value, closable, onClose }) => {
                        const label = labelById.get(value as number);
                        const frames = framesFor(value as number);
                        return (
                            <Tag color={label?.color} closable={closable} onClose={onClose}>
                                {label?.name ?? value}
                                {frames !== null && ` (${frames})`}
                            </Tag>
                        );
                    }}
                />
                <Segmented
                    className='cvat-search-match'
                    value={match}
                    onChange={(value) => setMatch(value as MatchMode)}
                    options={[
                        { value: 'any', label: 'Any of these' },
                        { value: 'all', label: 'All of these' },
                    ]}
                />
                <Select
                    className='cvat-search-stage-select'
                    value={stage}
                    options={STAGES}
                    onChange={setStage}
                />
            </div>

            {result && (
                <Text type='secondary' className='cvat-search-summary'>
                    {`${result.count} ${result.count === 1 ? 'image' : 'images'} found`}
                </Text>
            )}

            <div className='cvat-search-results'>
                {loading && !result && <Spin />}
                {!loading && !result && (
                    <Empty description='Choose a project and one or more classes to see the images that have them' />
                )}
                {result && result.count === 0 && <Empty description='No images have these classes' />}
                {result && result.count > 0 && (
                    <div className={`cvat-search-grid${loading ? ' cvat-search-grid-loading' : ''}`}>
                        {result.results.map((hit) => {
                            const href = `/tasks/${hit.task_id}/jobs/${hit.job_id}?frame=${hit.frame}`;
                            return (
                                <a
                                    key={`${hit.job_id}-${hit.frame}`}
                                    className='cvat-search-card'
                                    href={href}
                                    onClick={(event) => {
                                        if (event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
                                        event.preventDefault();
                                        history.push(href);
                                    }}
                                >
                                    <FrameThumbnail
                                        jobId={hit.job_id}
                                        frame={hit.frame}
                                        alt={hit.frame_name ?? `Frame ${hit.frame}`}
                                    />
                                    <div className='cvat-search-card-body'>
                                        <Text ellipsis className='cvat-search-card-name'>
                                            {hit.frame_name ?? `Frame ${hit.frame}`}
                                        </Text>
                                        <Text ellipsis type='secondary'>{hit.task_name}</Text>
                                        <Text type='secondary' className='cvat-search-card-job'>
                                            {`Job #${hit.job_id} · ${STAGE_NAMES[hit.job_stage] ?? hit.job_stage}`}
                                        </Text>
                                        <div className='cvat-search-card-labels'>
                                            {hit.labels.map((item) => {
                                                const label = labelById.get(item.label_id);
                                                return (
                                                    <Tag key={item.label_id} color={label?.color}>
                                                        {`${label?.name ?? item.label_id} × ${item.count}`}
                                                    </Tag>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </a>
                            );
                        })}
                    </div>
                )}
            </div>

            {result && result.count > PAGE_SIZE && (
                <Pagination
                    className='cvat-search-pagination'
                    current={page}
                    pageSize={PAGE_SIZE}
                    total={result.count}
                    showSizeChanger={false}
                    onChange={setPage}
                />
            )}
        </div>
    );
}

export default React.memo(SearchPageComponent);
