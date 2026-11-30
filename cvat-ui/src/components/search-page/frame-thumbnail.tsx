// Copyright (C) CVAT.ai Corporation
//
// SPDX-License-Identifier: MIT

import React, { useEffect, useRef, useState } from 'react';
import Spin from 'antd/lib/spin';
import { PictureOutlined } from '@ant-design/icons';

import { fetchFrameImage } from './api';

interface Props {
    jobId: number;
    frame: number;
    alt: string;
}

// Loads the frame only once the card scrolls into view, so a page of results stays quick
function FrameThumbnail({ jobId, frame, alt }: Readonly<Props>): JSX.Element {
    const ref = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(false);
    const [src, setSrc] = useState<string | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const element = ref.current;
        if (!element) return undefined;
        if (typeof IntersectionObserver === 'undefined') {
            setVisible(true);
            return undefined;
        }
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
                setVisible(true);
                observer.disconnect();
            }
        }, { rootMargin: '200px' });
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!visible) return undefined;
        let objectUrl: string | null = null;
        let cancelled = false;
        setFailed(false);
        fetchFrameImage(jobId, frame)
            .then((blob) => {
                if (cancelled) return;
                objectUrl = URL.createObjectURL(blob);
                setSrc(objectUrl);
            })
            .catch(() => {
                if (!cancelled) setFailed(true);
            });
        return () => {
            cancelled = true;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [visible, jobId, frame]);

    return (
        <div ref={ref} className='cvat-search-thumbnail'>
            {src && <img src={src} alt={alt} />}
            {!src && !failed && visible && <Spin size='small' />}
            {failed && <PictureOutlined className='cvat-search-thumbnail-failed' />}
        </div>
    );
}

export default React.memo(FrameThumbnail);
