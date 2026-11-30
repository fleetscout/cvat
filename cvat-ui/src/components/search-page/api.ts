// Copyright (C) CVAT.ai Corporation
//
// SPDX-License-Identifier: MIT

// Calls for the class search page. They go through cvat-core so the organisation
// context and authentication are applied.

import { getCore } from 'cvat-core-wrapper';

const core = getCore();

export type MatchMode = 'any' | 'all';

export interface SearchParams {
    projectId: number;
    labelIds: number[];
    match: MatchMode;
    stage: string | null;
    page: number;
    pageSize: number;
}

export interface FrameLabelCount {
    label_id: number;
    count: number;
}

export interface FrameHit {
    task_id: number;
    task_name: string;
    job_id: number;
    job_stage: string;
    job_state: string;
    frame: number;
    frame_name: string | null;
    labels: FrameLabelCount[];
}

export interface SearchResult {
    count: number;
    labels: { label_id: number; frames: number }[];
    results: FrameHit[];
}

function url(path: string): string {
    return `${core.config.backendAPI}${path}`;
}

export async function searchFramesByLabel(params: SearchParams): Promise<SearchResult> {
    const response = await core.server.request(url('/jobs/label_search'), {
        method: 'GET',
        params: {
            project_id: params.projectId,
            labels: params.labelIds.join(','),
            match: params.match,
            page: params.page,
            page_size: params.pageSize,
            ...(params.stage ? { stage: params.stage } : {}),
        },
    }) as { data: SearchResult };
    return response.data;
}

export async function fetchFrameImage(jobId: number, frame: number): Promise<Blob> {
    const response = await core.server.request(url(`/jobs/${jobId}/data`), {
        method: 'GET',
        params: { type: 'frame', number: frame, quality: 'compressed' },
        responseType: 'blob',
    }) as { data: Blob };
    return response.data;
}
