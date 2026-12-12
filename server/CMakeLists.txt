cmake_minimum_required(VERSION 3.16)
project(LongNightServer LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED YES)
set(CMAKE_CXX_EXTENSIONS NO)
if(CMAKE_CXX_COMPILER_ID MATCHES "Clang|GNU")
    add_compile_options(-Wall -Wextra -Wpedantic)
endif()

set(LONGNIGHT_CONFIG_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../shared/config")
add_library(longnight-core STATIC
    src/config.cpp
    src/district.cpp
    src/game.cpp
    src/json.cpp
    src/match.cpp
    src/population.cpp
    src/visibility.cpp
    src/support.cpp
)
target_include_directories(longnight-core PUBLIC src)
if(NOT APPLE)
    find_package(OpenSSL REQUIRED COMPONENTS Crypto)
    target_link_libraries(longnight-core PUBLIC OpenSSL::Crypto)
endif()

add_executable(longnight-server src/main.cpp src/websocket.cpp)
target_link_libraries(longnight-server PRIVATE longnight-core)
target_compile_definitions(longnight-server PRIVATE LONGNIGHT_DEFAULT_CONFIG_DIR="${LONGNIGHT_CONFIG_DIR}")

include(CTest)
if(BUILD_TESTING)
    add_executable(longnight-rules tests/rules.cpp)
    target_link_libraries(longnight-rules PRIVATE longnight-core)
    target_compile_definitions(longnight-rules PRIVATE LONGNIGHT_TEST_DIR="${CMAKE_CURRENT_SOURCE_DIR}/tests")
    add_test(NAME longnight-rules COMMAND longnight-rules "${LONGNIGHT_CONFIG_DIR}")
endif()
