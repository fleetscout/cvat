# Copyright (C) CVAT.ai Corporation
#
# SPDX-License-Identifier: MIT

"""
Finds the frames of a project or task that contain chosen labels, like the class filter on a
Roboflow dataset. Shapes and tags count; tracks do not, since FleetScout data is images.
"""

from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field

from django.db.models import Count, QuerySet
from rest_framework.exceptions import ValidationError

from cvat.apps.engine import models

MATCH_ANY = "any"
MATCH_ALL = "all"


@dataclass
class FrameHit:
    job: models.Job
    frame: int
    labels: dict[int, int] = field(default_factory=dict)  # label id -> number of objects
    name: str | None = None


@dataclass
class SearchResult:
    count: int
    label_frames: dict[int, int]  # label id -> frames with that label, among all matches
    hits: list[FrameHit]


def project_labels(*, project_id: int | None, task_id: int | None) -> QuerySet[models.Label]:
    labels = models.Label.objects.filter(parent__isnull=True)
    if task_id is not None:
        task = models.Task.objects.filter(pk=task_id).only("project_id").first()
        if task is None:
            raise ValidationError("Task not found")
        if task.project_id is not None:
            return labels.filter(project_id=task.project_id)
        return labels.filter(task_id=task_id)
    return labels.filter(project_id=project_id)


def _count_rows(model, job_ids: Iterable[int], label_ids: Sequence[int]):
    return (
        model.objects.filter(job_id__in=job_ids, label_id__in=label_ids)
        .filter(**({"parent__isnull": True} if model is models.LabeledShape else {}))
        .values("job_id", "frame", "label_id")
        .annotate(n=Count("id"))
        .order_by()
    )


def search(
    jobs: QuerySet[models.Job],
    *,
    label_ids: Sequence[int],
    match: str = MATCH_ANY,
    offset: int = 0,
    limit: int = 48,
) -> SearchResult:
    """
    `jobs` must already be limited to the jobs the user may see. Returns frames in task, then
    frame order, with how many objects of each chosen label each frame has.
    """

    jobs = jobs.filter(type=models.JobType.ANNOTATION, parent_job_id__isnull=True)
    job_by_id = {
        job.id: job
        for job in jobs.select_related("segment__task__data").only(
            "id",
            "stage",
            "state",
            "segment__task__id",
            "segment__task__name",
            "segment__task__data__id",
            "segment__task__data__start_frame",
            "segment__task__data__frame_filter",
            "segment__task__data__deleted_frames",
        )
    }

    per_frame: dict[tuple[int, int], dict[int, int]] = defaultdict(dict)
    for model in (models.LabeledShape, models.LabeledImage):
        for row in _count_rows(model, job_by_id.keys(), label_ids):
            labels = per_frame[(row["job_id"], row["frame"])]
            labels[row["label_id"]] = labels.get(row["label_id"], 0) + row["n"]

    wanted = set(label_ids)
    deleted = {
        job.id: set(job.segment.task.data.deleted_frames or ()) for job in job_by_id.values()
    }
    hits = []
    for (job_id, frame), labels in per_frame.items():
        job = job_by_id[job_id]
        if frame in deleted[job_id]:
            continue
        if match == MATCH_ALL and not wanted.issubset(labels):
            continue
        hits.append(FrameHit(job=job, frame=frame, labels=labels))

    hits.sort(key=lambda hit: (hit.job.segment.task.id, hit.frame))

    label_frames: dict[int, int] = defaultdict(int)
    for hit in hits:
        for label_id in hit.labels:
            label_frames[label_id] += 1

    page = hits[offset : offset + limit]
    _add_frame_names(page)
    return SearchResult(count=len(hits), label_frames=dict(label_frames), hits=page)


def _add_frame_names(hits: list[FrameHit]) -> None:
    by_data: dict[int, list[FrameHit]] = defaultdict(list)
    for hit in hits:
        by_data[hit.job.segment.task.data.id].append(hit)

    for data_id, data_hits in by_data.items():
        db_data = data_hits[0].job.segment.task.data
        step = db_data.get_frame_step()
        abs_frame = {hit.frame: db_data.start_frame + hit.frame * step for hit in data_hits}
        names = dict(
            models.Image.objects.filter(
                data_id=data_id, frame__in=set(abs_frame.values())
            ).values_list("frame", "path")
        )
        for hit in data_hits:
            path = names.get(abs_frame[hit.frame])
            hit.name = path.rsplit("/", 1)[-1] if path else None
