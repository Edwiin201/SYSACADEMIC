"""Comprueba que la API local entrega datos del demo según el rol autenticado."""

import json
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import create_access_token
from app.modules.auth.models import User


def fetch(path: str, token: str):
    request = Request(
        f'http://127.0.0.1:8000/api/{path}',
        headers={'Authorization': f'Bearer {token}'},
    )
    try:
        with urlopen(request, timeout=15) as response:
            return response.status, json.load(response)
    except HTTPError as error:
        return error.code, None


def main():
    with SessionLocal() as db:
        users = db.scalars(select(User).order_by(User.id)).all()
        for user in users:
            token = create_access_token(user.id)
            results = {}
            for path in ('students', 'grades', 'attendance', 'schedules', 'payments'):
                status, data = fetch(path, token)
                results[path] = f'{status}/{len(data)}' if isinstance(data, list) else str(status)
            print(f'{user.username} ({user.role_code}): {results}')
            if user.role_code in ('ESTUDIANTE', 'APODERADO'):
                status, students = fetch('students', token)
                assert status == 200 and len(students) == 1, 'La vista personal debe limitarse al estudiante vinculado'
                student_id = students[0]['id']
                status, enrollments = fetch('students/enrollments/list', token)
                assert status == 200 and all(item['student_id'] == student_id for item in enrollments)
                ids = {item['id'] for item in enrollments}
                for path in ('grades', 'attendance'):
                    status, rows = fetch(path, token)
                    assert status == 200 and all(item['enrollment_id'] in ids for item in rows), path
                assert fetch('payments', token)[0] == 403


if __name__ == '__main__':
    main()
