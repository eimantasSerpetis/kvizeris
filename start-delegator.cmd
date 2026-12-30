@echo off
rem Starts the Kvizeris delegator session in this folder with the project settings.
rem Model and thinking level come from .pi\settings.json (GLM 5.4).
cd /d "%~dp0"
pi --approve %*
