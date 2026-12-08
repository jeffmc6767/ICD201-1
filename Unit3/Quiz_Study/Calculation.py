def main():
    num_students = int(input("Enter the number of students in the class: "))
    marks = []

    for i in range(1, num_students + 1):
        mark = float(input(f"Enter mark for student {i}: "))
        marks.append(mark)

    print("\nEntered marks:", marks)

    if len(marks) > 0:
        highest = max(marks)
        lowest = min(marks)
        failing_count = sum(1 for m in marks if m < 50)
        average = sum(marks) / len(marks)

        print(f"Highest mark: {highest}")
        print(f"Lowest mark: {lowest}")
        print(f"Number of failing students (below 50): {failing_count}")
        print(f"Class average: {average:.2f}")
    else:
        print("No marks were entered.")


if __name__ == "__main__":
    main()
