cmake_minimum_required(VERSION 3.20...3.28)
project(neo_dashboard NONE)

find_package(ament_cmake REQUIRED)

install(DIRECTORY launch web DESTINATION share/${PROJECT_NAME})

ament_package()
