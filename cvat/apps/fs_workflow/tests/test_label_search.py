# Copyright (C) CVAT.ai Corporation
#
# SPDX-License-Identifier: MIT

from rest_framework import status

from cvat.apps.engine.models import (
    Job,
    Label,
    LabeledImage,
    LabeledShape,
    Project,
    StageChoice,
)
from cvat.apps.engine.tests.test_rest_api import create_db_users, create_dummy_db_tasks
from cvat.apps.engine.tests.utils import ApiTestBase, ForceLogin


class LabelSearchAPITestCase(ApiTestBase):
    @classmethod
    def setUpTestData(cls):
        create_db_users(cls)

    def setUp(self):
        super().setUp()

        self.project = Project.objects.create(name="hgv", owner=self.owner)
        self.dent = Label.objects.create(project=self.project, name="dent")
        self.scratch = Label.objects.create(project=self.project, name="scratch")
        self.null = Label.objects.create(project=self.project, name="null", type="tag")

        tasks = create_dummy_db_tasks(self, project=self.project)
        self.task = tasks[0]  # owner's task, 100 frames, one job
        self.job = Job.objects.get(segment__task_id=self.task.id)

        self._shape(self.dent, 3)
        self._shape(self.dent, 3)
        self._shape(self.scratch, 3)
        self._shape(self.scratch, 10)
        self._shape(self.dent, 50)
        LabeledImage.objects.create(job=self.job, label=self.null, frame=7, group=0)

    def _shape(self, label, frame, job=None):
        LabeledShape.objects.create(
            job=job or self.job,
            label=label,
            frame=frame,
            group=0,
            type="rectangle",
            points=[1, 2, 3, 4],
        )

    def _search(self, user, labels, **params):
        params = {"project_id": self.project.id, "labels": ",".join(map(str, labels)), **params}
        with ForceLogin(user, self.client):
            return self.client.get("/api/jobs/label_search", params)

    @staticmethod
    def _frames(response):
        return [(item["job_id"], item["frame"]) for item in response.data["results"]]

    def test_finds_frames_with_any_of_the_labels(self):
        response = self._search(self.admin, [self.dent.id, self.scratch.id])

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(
            self._frames(response), [(self.job.id, 3), (self.job.id, 10), (self.job.id, 50)]
        )
        self.assertEqual(response.data["count"], 3)
        first = response.data["results"][0]
        self.assertEqual(
            first["labels"],
            [{"label_id": self.dent.id, "count": 2}, {"label_id": self.scratch.id, "count": 1}],
        )
        self.assertEqual(first["task_id"], self.task.id)
        self.assertEqual(
            response.data["labels"],
            [{"label_id": self.dent.id, "frames": 2}, {"label_id": self.scratch.id, "frames": 2}],
        )

    def test_match_all_needs_every_label(self):
        response = self._search(self.admin, [self.dent.id, self.scratch.id], match="all")

        self.assertEqual(self._frames(response), [(self.job.id, 3)])

    def test_finds_tags(self):
        response = self._search(self.admin, [self.null.id])

        self.assertEqual(self._frames(response), [(self.job.id, 7)])

    def test_filters_by_stage(self):
        self.job.stage = StageChoice.ACCEPTANCE
        self.job.save()

        self.assertEqual(
            self._search(self.admin, [self.dent.id], stage="annotation").data["count"], 0
        )
        self.assertEqual(
            self._search(self.admin, [self.dent.id], stage="acceptance").data["count"], 2
        )

    def test_pages(self):
        response = self._search(self.admin, [self.dent.id, self.scratch.id], page=2, page_size=2)

        self.assertEqual(response.data["count"], 3)
        self.assertEqual(self._frames(response), [(self.job.id, 50)])

    def test_skips_deleted_frames(self):
        self.task.data.deleted_frames = [3]
        self.task.data.save()

        response = self._search(self.admin, [self.dent.id])

        self.assertEqual(self._frames(response), [(self.job.id, 50)])

    def test_only_shows_jobs_the_user_can_see(self):
        # The annotator has no jobs in this project
        response = self._search(self.annotator, [self.dent.id])

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["count"], 0)

        self.job.assignee = self.annotator
        self.job.save()
        self.assertEqual(self._search(self.annotator, [self.dent.id]).data["count"], 2)

    def test_rejects_labels_from_another_project(self):
        other = Project.objects.create(name="cars", owner=self.owner)
        wheel = Label.objects.create(project=other, name="wheel")

        response = self._search(self.admin, [self.dent.id, wheel.id])

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_needs_a_label_and_one_of_project_or_task(self):
        self.assertEqual(self._search(self.admin, []).status_code, status.HTTP_400_BAD_REQUEST)
        with ForceLogin(self.admin, self.client):
            response = self.client.get("/api/jobs/label_search", {"labels": self.dent.id})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_searches_one_task(self):
        response = self._search(self.admin, [self.dent.id], project_id="", task_id=self.task.id)

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["count"], 2)

    def test_anonymous_user_cannot_search(self):
        response = self.client.get(
            "/api/jobs/label_search", {"project_id": self.project.id, "labels": self.dent.id}
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
